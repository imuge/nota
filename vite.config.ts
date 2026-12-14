import { defineConfig, type Plugin } from 'vite';
import path from 'node:path';

// Vditor 4 在代码块复制按钮上用内联 onclick/onmouseover；MV3 CSP 拒绝内联处理器。
// 构建期把这一个模板替换成无内联属性的版本，复制行为由 src/editor.ts 的事件委托接管。
function vditorCspPatch(): Plugin {
  return {
    name: 'vditor-csp-patch',
    enforce: 'pre',
    transform(code, id) {
      if (!id.includes('/vditor/dist/index.js')) return;
      const marker = 'divElement.innerHTML = "<span aria-label=';
      const endMarker = '.concat(iconHTML, "</span>");';
      const start = code.indexOf(marker);
      const end = code.indexOf(endMarker, start);
      if (start === -1 || end === -1) return;
      const replacement =
        `divElement.innerHTML = '<span aria-label="复制" class="vditor-tooltipped vditor-tooltipped__w">' + iconHTML + '</span>';`;
      return code.slice(0, start) + replacement + code.slice(end + endMarker.length);
    }
  };
}

export default defineConfig({
  plugins: [vditorCspPatch()],
  build: {
    outDir: 'dist',
    emptyOutDir: true,
    target: 'es2022',
    rollupOptions: {
      input: path.resolve(process.cwd(), 'newtab.html')
    }
  }
});
