import assert from "node:assert/strict";
import {test} from "node:test";
import {createRouteGuard} from "./ags-b53-hosted-route-guard.mjs";
const closedError=()=>Object.assign(new Error("route.fetch: Target page, context or browser has been closed"),{name:"TargetClosedError"});
test("normal routing is unchanged",async()=>{
  let served=0,aborted=0;
  const guard=createRouteGuard({close:async()=>{}},async()=>{served++;},()=>"buyer");
  await guard.handle({abort:async()=>{aborted++;}});
  await guard.close();
  assert.equal(served,1);assert.equal(aborted,0);
  assert.equal(guard.state.pending.size,0);assert.deepEqual(guard.state.errors,[]);
});
test("in-flight request rejected by intentional context close is drained",async()=>{
  let rejectFetch;
  const guard=createRouteGuard({close:async()=>rejectFetch(closedError())},
    ()=>new Promise((resolve,reject)=>{rejectFetch=reject;}),()=>"browser-teardown");
  const task=guard.handle({abort:async()=>{}});
  await guard.close();await task;
  assert.equal(guard.state.cancelled,1);assert.equal(guard.state.pending.size,0);
  assert.deepEqual(guard.state.errors,[]);
});
test("unexpected request failure before shutdown remains a failing diagnostic, without secret-bearing text",async()=>{
  let aborted=0;
  const guard=createRouteGuard({close:async()=>{}},async()=>{throw new Error("DO_NOT_LOG_SYNTHETIC_COOKIE");},()=>"processor");
  await guard.handle({abort:async()=>{aborted++;}});
  await guard.close();
  assert.equal(aborted,1);assert.deepEqual(guard.state.errors,[{phase:"processor",name:"Error"}]);
});
test("new requests during closing are blocked; unrelated errors still fail",async()=>{
  let served=0,aborted=0;
  const guard=createRouteGuard({close:async()=>{}},async()=>{served++;},()=>"browser-teardown");
  guard.beginClose();
  await guard.handle({abort:async()=>{aborted++;}});
  await guard.handle({abort:async()=>{throw new Error("Unexpected teardown failure");}});
  await guard.close();
  assert.equal(served,0);assert.equal(aborted,1);
  assert.deepEqual(guard.state.errors,[{phase:"browser-teardown",name:"Error"}]);
});
test("unplanned target closure is not silently treated as deliberate shutdown",async()=>{
  const guard=createRouteGuard({close:async()=>{}},async()=>{throw closedError();},()=>"processor");
  await guard.handle({abort:async()=>{}});
  await guard.close();
  assert.equal(guard.state.cancelled,0);
  assert.deepEqual(guard.state.errors,[{phase:"processor",name:"TargetClosedError"}]);
});
