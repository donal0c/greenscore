import fs from "node:fs";
import path from "node:path";

export default function handler(req, res) {
  const cwd = process.cwd();
  const info = {};
  
  // List root
  try { info.varTask = fs.readdirSync("/var/task"); } catch(e) { info.varTask = e.message; }
  try { info.varTaskApi = fs.readdirSync("/var/task/api"); } catch(e) { info.varTaskApi = e.message; }
  try { info.varTaskApiData = fs.readdirSync("/var/task/api/data"); } catch(e) { info.varTaskApiData = e.message; }
  
  res.json({ cwd, info });
}
