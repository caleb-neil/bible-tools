import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig, type Plugin } from 'vite';

const root = import.meta.dirname;

/**
 * Wraps each page in src/layout.html, so the header is written once.
 * A page starts with `<!-- title: ... -->` and may add `<!-- description: ... -->`.
 */
function layout(): Plugin {
  const file = resolve(root, 'src/layout.html');
  const defaultDescription = "Study aids to help you read and understand God's word.";

  return {
    name: 'layout',
    configureServer(server) {
      server.watcher.add(file);
    },
    transformIndexHtml: {
      order: 'pre',
      handler(page, { path }) {
        const values: Record<string, string> = {};
        const content = page.replace(/<!-- (title|description): (.*?) -->\s*/g, (_, key, value) => {
          values[key] = value;
          return '';
        });
        if (!values.title) throw new Error(`${path} needs a <!-- title: ... --> comment`);
        values.description ??= defaultDescription;
        values.content = content.trim();

        // /projects/genealogy.html is served as /projects/genealogy, and /index.html as /
        const url = path.replace(/(index)?\.html$/, '').replace(/(.)\/$/, '$1');
        return readFileSync(file, 'utf8')
          .replace(/\{\{(\w+)\}\}/g, (_, key) => values[key])
          .replace(`class="nav-link" href="${url}"`, '$& aria-current="page"');
      },
    },
  };
}

export default defineConfig({
  appType: 'mpa',
  plugins: [layout()],
  build: {
    rolldownOptions: {
      input: ['index.html', 'about.html', 'projects.html', 'projects/genealogy.html', '404.html']
        .map((page) => resolve(root, page)),
    },
  },
  server: {
    // The Rust backend, started with `cargo run`.
    proxy: { '/api': 'http://127.0.0.1:3000' },
  },
});
