// Guard the entire asynchronous routing callback, including deliberate shutdown.
// Never log Playwright exception messages: their call logs may include auth headers.
const safeName = e => ["TargetClosedError","TimeoutError","Error","AbortError"].includes(e?.name) ? e.name : "Error";
const isClosed = e => e?.name === "TargetClosedError" ||
  /Target page, context or browser has been closed|Request context disposed/i.test(String(e?.message ?? ""));
export function createRouteGuard(context, serve, phase) {
  const state={closing:false,closed:false,pending:new Set(),errors:[],cancelled:0};
  const record=(error)=> {
    if(state.closing&&isClosed(error)) state.cancelled++;
    else state.errors.push({phase:phase(),name:safeName(error)});
  };
  function handle(route) {
    let task;
    task=(async()=>{
      try {
        if(state.closing) await route.abort("blockedbyclient");
        else await serve(route);
      } catch(error) {
        record(error);
        if(!state.closing) {
          try { await route.abort("blockedbyclient"); }
          catch(abortError) { record(abortError); }
        }
      }
    })().finally(()=>state.pending.delete(task));
    state.pending.add(task);
    return task;
  }
  function beginClose(){state.closing=true;}
  async function close() {
    if(state.closed)return;
    beginClose();
    try {await context.close();}
    catch(error){record(error);}
    await Promise.allSettled([...state.pending]);
    if(state.pending.size)state.errors.push({phase:"browser-teardown",name:"PendingRoute"});
    state.closed=true;
  }
  return {handle,beginClose,close,state};
}
