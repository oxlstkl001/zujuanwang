// ==UserScript==
// @name         试卷保存助手
// @version      1.4.0
// @description  手术式移除干扰+原地打印，不破坏原有 DOM 图片
// @match        *://*.zujuan.xkw.com/*
// @match        *://zujuan.xkw.com/*
// @match        *://*.zujuan.com/*
// @match        *://zujuan.com/*
// @match        *://*.21cnjy.com/*
// @match        *://21cnjy.com/*
// @grant        GM_addStyle
// @run-at       document-end
// ==/UserScript==

(function () {
  'use strict';

  const REMOVE = [
    '.header', '.footer', '.side', '.sidebar',
    '.ad', '.advertisement', '.banner',
    '.nav', '.navbar', '.top-bar', '.bottom-bar',
    '.pay-bar', '.pay-overlay', '.download-bar',
    '.vip-only', '.login-tip',
    '[class*="pay"]', '[class*="vip"]',
    '[class*="ad"]', '[class*="banner"]', '[class*="float"]',
    '[id*="pay"]', '[id*="ad"]', '[id*="float"]',
    'iframe', '.popup', '.modal', '.mask', '.overlay',
  ];
  const LAZY_ATTRS = ['data-src', 'data-original', 'data-lazy-src', 'data-real-src'];

  // 触发懒加载（在原 DOM 上直接操作）
  function fixImages() {
    document.querySelectorAll('img').forEach(img => {
      for (const attr of LAZY_ATTRS) {
        if (img.hasAttribute(attr) && !img.getAttribute('src')) {
          img.setAttribute('src', img.getAttribute(attr));
        }
      }
    });
  }

  function waitMathJax() {
    if (!window.MathJax) return Promise.resolve();
    try {
      if (MathJax.typesetPromise) return MathJax.typesetPromise().catch(() => {});
      if (MathJax.Hub && MathJax.Hub.queue) {
        return new Promise(r => { MathJax.Hub.Queue(r); });
      }
    } catch (e) {}
    return Promise.resolve();
  }

  function waitAllImages() {
    return Promise.allSettled(
      Array.from(document.querySelectorAll('img')).map(img =>
        new Promise(r => {
          if (img.complete) return r();
          img.onload = r;
          img.onerror = r;
          setTimeout(r, 15000);
        })
      )
    );
  }

  // 手术式移除干扰元素（记录以便恢复）
  function removeJunk() {
    const all = Array.from(document.querySelectorAll(REMOVE.join(',')));
    const saved = all.map(el => ({
      parent: el.parentElement,
      next: el.nextElementSibling,
      el,
    }));
    all.forEach(el => el.remove());
    return saved;
  }

  function restoreJunk(saved) {
    saved.forEach(({ parent, next, el }) => {
      if (parent) {
        if (next && next.parentElement === parent) parent.insertBefore(el, next);
        else parent.appendChild(el);
      }
    });
  }

  // ─── 打印：原地模式 ──────────────────────────────────
  async function printOnPage() {
    fixImages();
    await waitMathJax();
    await waitAllImages();

    // 移除干扰（记住位置以便恢复）
    const removed = removeJunk();

    // 注入打印样式（只隐藏垃圾，不改变内容位置）
    const style = document.createElement('style');
    style.id = 'exam-saver-print-style';
    style.textContent = `
@media print {
  @page { margin: 15mm; }
  body { background: #fff !important; }
  ${REMOVE.join(', ')} { display: none !important; }
  img { max-width: 100% !important; height: auto !important; page-break-inside: avoid; }
  svg { max-width: 100%; height: auto; }
}`;

    document.head.appendChild(style);
    window.print();

    // 恢复
    style.remove();
    restoreJunk(removed);
  }

  // ─── 导出 HTML ────────────────────────────────────────
  async function exportHTML() {
    const content = document.querySelector(
      '.paper-box, .exam-content, .testPaper, .subject-paper, ' +
      '.question-list, #questionList, .main-content, .paper-container, .content-box, ' +
      'article, main, .content, #content'
    ) || document.body;

    fixImages();
    await waitMathJax();
    await waitAllImages();

    const clone = content.cloneNode(true);
    REMOVE.forEach(sel => clone.querySelectorAll(sel).forEach(el => el.remove()));
    clone.querySelectorAll('*').forEach(el => {
      if (!el.children.length && !el.textContent.trim() &&
          !el.querySelector('img') && !el.querySelector('svg')) el.remove();
    });
    clone.querySelectorAll('img').forEach(img => {
      const src = img.getAttribute('src');
      if (src && !src.startsWith('data:') && !src.startsWith('http')) {
        try { img.setAttribute('src', new URL(src, location.href).href); } catch (e) {}
      }
    });

    const links = Array.from(document.querySelectorAll('link[rel="stylesheet"]'))
      .map(l => l.outerHTML).join('\n');
    const styles = Array.from(document.querySelectorAll('style'))
      .map(s => s.outerHTML).join('\n');

    const html = `<!DOCTYPE html>
<html><head><meta charset="UTF-8">
<title>${document.title}</title>
${links}${styles}
<style>
*{box-sizing:border-box}
body{padding:40px 20px;margin:0 auto;max-width:210mm;font-family:"Microsoft YaHei","PingFang SC",SimSun,serif;line-height:1.8;color:#000}
img{max-width:100%!important;height:auto!important}
svg{max-width:100%;height:auto}
table{max-width:100%;border-collapse:collapse}
</style></head><body>${clone.innerHTML}</body></html>`;

    const blob = new Blob([html], { type: 'text/html;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${document.title.replace(/[/\\?%*:|"<>]/g, '') || '试卷'}.html`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  // ─── UI ───────────────────────────────────────────────
  function init() {
    GM_addStyle(`
.exam-sb{position:fixed;right:20px;bottom:100px;z-index:999999;padding:10px 18px;background:#4A90D9;color:#fff;border:none;border-radius:8px;font-size:14px;cursor:pointer;box-shadow:0 2px 12px rgba(0,0,0,.15);font-family:"Microsoft YaHei",sans-serif;transition:all .2s}
.exam-sb:hover{opacity:.85;transform:translateY(-1px)}
.exam-sm{position:fixed;right:20px;bottom:150px;z-index:999999;display:none;background:#fff;border-radius:8px;box-shadow:0 4px 20px rgba(0,0,0,.2);overflow:hidden;min-width:140px}
.exam-sm.show{display:block}
.exam-sm-item{padding:10px 18px;cursor:pointer;font-size:13px;color:#333;font-family:"Microsoft YaHei",sans-serif;border-bottom:1px solid #f0f0f0;transition:background .15s}
.exam-sm-item:hover{background:#f5f8ff;color:#4A90D9}
.exam-sm-item:last-child{border-bottom:none}`);

    const btn = document.createElement('button');
    btn.className = 'exam-sb';
    btn.textContent = '📄 保存试卷';
    document.body.appendChild(btn);

    const menu = document.createElement('div');
    menu.className = 'exam-sm';
    menu.innerHTML = `
<div class="exam-sm-item" data-a="print">🖨️ 打印为 PDF</div>
<div class="exam-sm-item" data-a="html">📄 导出为 HTML</div>
<div class="exam-sm-item" data-a="copy">📋 复制纯文本</div>`;
    document.body.appendChild(menu);

    let busy = false;

    btn.addEventListener('click', e => {
      e.stopPropagation();
      menu.classList.toggle('show');
    });
    document.addEventListener('click', () => menu.classList.remove('show'));

    menu.addEventListener('click', async e => {
      const item = e.target.closest('.exam-sm-item');
      if (!item || busy) return;
      busy = true;
      menu.classList.remove('show');

      try {
        switch (item.dataset.a) {
          case 'print':
            await printOnPage();
            break;
          case 'html':
            await exportHTML();
            break;
          case 'copy': {
            const el = document.querySelector('.paper-box, .exam-content, .testPaper, .subject-paper, .question-list, #questionList, .main-content, .paper-container, .content-box') || document.body;
            await navigator.clipboard.writeText(el.textContent.trim());
            alert('已复制');
            break;
          }
        }
      } catch (err) {
        console.error(err);
        alert('失败：' + err.message);
      } finally {
        busy = false;
      }
    });
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
  else init();
})();
