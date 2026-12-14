import { cp, mkdir, readFile, writeFile } from "node:fs/promises";

await mkdir("dist/web", { recursive: true });
await cp("web/index.html", "dist/web/index.html");
await cp("web/styles.css", "dist/web/styles.css");
await mkdir("dist/examples", { recursive: true });
await cp("examples", "dist/examples", { recursive: true, force: true });

// Tauri needs an index.html at the root of frontendDist. Keep the browser
// preview layout untouched and generate a desktop entrypoint from it.
let desktopHtml = await readFile("web/index.html", "utf8");
desktopHtml = desktopHtml
  .replace('href="./styles.css"', 'href="./web/styles.css"')
  .replace('src="../src/editor/main.js"', 'src="./src/editor/main.js"');
await writeFile("dist/index.html", desktopHtml, "utf8");
