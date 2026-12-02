/** COMPANY-UX2.D.3 — synthetic, local-only CSV/XLSX import acceptance. */
import assert from "node:assert/strict";
import { readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { chromium } from "playwright";
import { createClient } from "@supabase/supabase-js";
import { zipSync, strToU8 } from "fflate";

const base = process.env.DEMOTEST23_WEB_URL;
assert.equal(base, "http://127.0.0.1:3000");
assert.equal(process.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
assert.ok(process.env.RUNNER_TEMP);
const people = JSON.parse(readFileSync(path.join(process.env.RUNNER_TEMP,"demotest23-personas.json"),"utf8"));
const owner = people.find(p => p.id === "buyer");
const viewer = people.find(p => p.id === "buyerViewer");
assert.ok(owner && viewer);
const companyId = "00000000-0000-4000-8000-000000026160";
const output = path.join(process.env.RUNNER_TEMP,"netro14d-synthetic-visual");
mkdirSync(output,{recursive:true});
const options = {auth:{persistSession:false,autoRefreshToken:false}};
async function signed(person) {
  const client = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL,process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,options);
  const login = await client.auth.signInWithPassword({email:person.email,password:person.password});
  assert.ifError(login.error);
  return client;
}
const admin = await signed(owner);
const viewerClient = await signed(viewer);

function xlsxFile(product) {
  const escape = value => String(value).replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;");
  const labels = ["Prodotto","Quantità","Unità","Tipo","Magazzino"];
  const values = [product,"2.5","pcs","stock","Brescia"];
  const alphabet = ["A","B","C","D","E"];
  const row = (cells,index) => "<row r=\"" + index + "\">" + cells.map((v,i) =>
    i===1 && index===2 ? "<c r=\"" + alphabet[i] + index + "\"><v>" + v + "</v></c>" :
      "<c r=\"" + alphabet[i] + index + "\" t=\"inlineStr\"><is><t>" + escape(v) + "</t></is></c>").join("") + "</row>";
  const sheet = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' +
    row(labels,1)+row(values,2)+'</sheetData></worksheet>';
  const entries = {
    "[Content_Types].xml": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '</Types>',
    "_rels/.rels": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    "xl/workbook.xml": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" ' +
      'xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="Stock" sheetId="1" r:id="rId1"/></sheets></workbook>',
    "xl/_rels/workbook.xml.rels": '<?xml version="1.0" encoding="UTF-8"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '</Relationships>',
    "xl/worksheets/sheet1.xml": sheet,
  };
  return Buffer.from(zipSync(Object.fromEntries(Object.entries(entries).map(([key,xml])=>[key,strToU8(xml)]))));
}
async function rpcRows() {
  const result = await admin.rpc("netprofile_ux1b_manage",{
    p_organization_id:owner.org,p_company_id:companyId
  });
  assert.ifError(result.error);
  return result.data;
}
async function publicRows() {
  const result = await admin.rpc("netprofile_ux1b_public",{
    p_organization_id:owner.org,p_company_id:companyId
  });
  assert.ifError(result.error);
  return result.data;
}
const browser = await chromium.launch({headless:true,executablePath:"/usr/bin/google-chrome",args:["--no-sandbox"]});
try {
  const forbidden = await viewerClient.rpc("company_ux2d3_import_drafts",{
    p_organization_id:owner.org,p_company_id:companyId,p_rows:[]
  });
  assert.equal(forbidden.error?.code,"42501","viewer import must be denied");

  for (const width of [1440,390,320]) {
    const context=await browser.newContext({viewport:{width,height:850},deviceScaleFactor:1});
    await context.route("**/*",route=>["127.0.0.1","localhost"].includes(new URL(route.request().url()).hostname)?route.continue():route.abort());
    const page=await context.newPage();
    try {
      await page.goto(base+"/login",{waitUntil:"domcontentloaded",timeout:90000});
      await page.locator('input[name="email"]').fill(owner.email);
      await page.locator('input[name="password"]').fill(owner.password);
      await page.getByRole("button",{name:"Accedi",exact:true}).click();
      await page.waitForURL(url=>url.pathname==="/dashboard",{timeout:90000});
      const response=await page.goto(base+"/company/profile#stock",{waitUntil:"domcontentloaded",timeout:90000});
      assert.equal(response?.status(),200);
      const manager=page.getByTestId("network-stock-manager");
      await manager.waitFor({state:"visible"});
      await manager.getByTestId("stock-import-open").click();
      const panel=manager.getByTestId("stock-import-panel");
      await panel.waitFor({state:"visible"});

      const product="D3 browser CSV test "+width;
      const csv="Prodotto;Quantità;Unità;Tipo;Norma;Grado;Dimensioni;Magazzino\n"+
        product+";12,500;t;magazzino;EN 10219;S355J2H;100x100x6;Brescia\n"+
        product+";18,500;t;magazzino;EN 10219;S355J2H;100x100x6;Brescia\n"+
        "D3 invalid;0;t;stock;;;;\n";
      await panel.getByTestId("stock-import-file").setInputFiles({name:"synthetic.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
      await panel.getByTestId("stock-import-counts").getByText("1 riga valida").waitFor({state:"visible"});
      assert.match(await panel.getByTestId("stock-import-counts").innerText(),/1 riga con errori/);
      assert.match(await panel.getByTestId("stock-import-counts").innerText(),/1 riga duplicata nel file/);
      assert.equal(await panel.getByTestId("stock-import-confirm").isDisabled(),true,"explicit consent required");
      const widths=await page.evaluate(()=>({viewport:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth}));
      assert.ok(widths.scroll<=widths.viewport+1,"D.3 horizontal overflow "+width+": "+JSON.stringify(widths));
      await page.screenshot({path:path.join(output,"company-ux2d3-import-"+width+".png"),fullPage:true,animations:"disabled",caret:"initial"});
      await panel.locator('input[type="checkbox"]').check();
      await panel.getByTestId("stock-import-confirm").click();
      await manager.getByTestId("stock-feedback").getByText(/1 bozza privata creata/).waitFor({state:"visible",timeout:40000});
      const imported=(await rpcRows()).filter(x=>x.product_name===product);
      assert.equal(imported.length,1,"only the validated unique CSV row is saved");
      assert.equal(imported[0].publication_status,"draft");
      assert.equal(Number(imported[0].quantity),12.5);
      assert.equal((await publicRows()).some(x=>x.product_name===product),false,"import never publishes");

      // Re-uploading after an uncertain network response must not make duplicates.
      await panel.getByTestId("stock-import-file").setInputFiles({name:"repeat.csv",mimeType:"text/csv",buffer:Buffer.from(csv)});
      await panel.getByTestId("stock-import-counts").getByText("1 riga valida").waitFor({state:"visible"});
      await panel.locator('input[type="checkbox"]').check();
      await panel.getByTestId("stock-import-confirm").click();
      await manager.getByTestId("stock-feedback").getByText(/0 bozze private create/).waitFor({state:"visible",timeout:40000});
      assert.equal((await rpcRows()).filter(x=>x.product_name===product).length,1,"reimport is idempotent");

      if(width===1440){
        const excelProduct="D3 browser XLSX test "+width;
        await panel.getByTestId("stock-import-file").setInputFiles({
          name:"synthetic.xlsx",
          mimeType:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
          buffer:xlsxFile(excelProduct)
        });
        await panel.getByTestId("stock-import-counts").getByText("1 riga valida").waitFor({state:"visible",timeout:25000});
        await panel.locator('input[type="checkbox"]').check();
        await panel.getByTestId("stock-import-confirm").click();
        await manager.getByTestId("stock-feedback").getByText(/1 bozza privata creata/).waitFor({state:"visible",timeout:40000});
        assert.equal((await rpcRows()).filter(x=>x.product_name===excelProduct&&x.publication_status==="draft").length,1);
      }
      await panel.getByRole("button",{name:"Chiudi"}).click();
      assert.equal(await manager.getByTestId("stock-import-panel").count(),0);
      console.log("COMPANY-UX2.D.3 Chrome PASS",width,"CSV validation/mapping/preview, consent, idempotency, privacy and responsive");
    } catch(error) {
      try { await page.screenshot({path:path.join(output,"company-ux2d3-failed-"+width+".png"),fullPage:true,timeout:10000}); } catch {}
      throw error;
    } finally { await context.close(); }
  }
} finally {
  // Synthetic rows are isolated to the CI-only local database and never copied.
  await browser.close();
  await admin.auth.signOut();
  await viewerClient.auth.signOut();
}
