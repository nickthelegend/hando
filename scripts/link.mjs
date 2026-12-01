// Materialize the declared pnpm links without allocating a package store.
import { access, mkdir, readFile, symlink, realpath, lstat, unlink } from "node:fs/promises";
import path from "node:path";
const { dependencies } = JSON.parse(await readFile("package.json"));
for (const [name, spec] of Object.entries(dependencies)) {
  const source = path.resolve(spec.slice("link:".length));
  await access(source);
  const target = path.resolve("node_modules", name);
  await mkdir(path.dirname(target), { recursive: true });
  try {
    await symlink(path.relative(path.dirname(target), source), target, "dir");
  } catch (e) {
    if (e.code !== "EEXIST" || !(await lstat(target)).isSymbolicLink()) throw e;
    if ((await realpath(target).catch(() => null)) !== (await realpath(source))) {
      await unlink(target);
      await symlink(path.relative(path.dirname(target), source), target, "dir");
    }
  }
}
