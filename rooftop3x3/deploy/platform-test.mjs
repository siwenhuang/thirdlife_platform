import { attachCourt } from "../../src/server/games/court.mjs";
import { createServer } from "node:http";
import { resolve } from "node:path";
import { spawn } from "node:child_process";
import { once } from "node:events";
import assert from "node:assert/strict";

const url = process.env.COURT_TEST_DB;
assert.ok(url?.includes("@127.0.0.1:"), "local test database required");
const servers = [];
const endpoints = [];
try {
  for (const port of [9121, 9122]) {
    const server = createServer();
    attachCourt(server, {directory:resolve("rooftop3x3/build/bundle"), port, url});
    server.listen(0,"127.0.0.1");
    await once(server,"listening");
    servers.push(server);
    endpoints.push("http://127.0.0.1:"+server.address().port+"/games/basketball");
  }
  const test = spawn(process.execPath,["rooftop3x3/deploy/smoke.mjs",...endpoints],{stdio:"inherit"});
  const [result] = await once(test,"exit");
  assert.equal(result,0);
  console.log("PASS: six players split across two platform instances, reconnect on another instance");
} finally {
  for (const server of servers) server.close();
}
