#!/usr/bin/env node
import { runCli } from "../agent/negotiate.mjs";

await runCli(process.argv.slice(2));
