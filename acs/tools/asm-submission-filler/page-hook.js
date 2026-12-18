/**
 * MAIN-world hook.
 *
 * The ACS submission form uploads files by creating a *detached* <input type=file>,
 * calling .click() on it (which opens the native OS file dialog), and reading the
 * chosen file from that input's `change` event. The input never lives in the DOM,
 * so a content script can't find it — and a content script's prototype patch only
 * affects its own isolated world, not the page's.
 *
 * This script runs in the page's MAIN world (see manifest) and patches
 * HTMLInputElement.prototype.click: when the app clicks its file input and we have
 * a queued file, we inject that file and fire `change` instead of opening the dialog.
 *
 * The file is handed over from the content script via window.postMessage as a
 * { name, mime, dataUrl } descriptor (guaranteed serializable across worlds).
 */
(() => {
  if (window.__acsFillerHookInstalled) return;
  window.__acsFillerHookInstalled = true;

  let queued = null; // File waiting to be injected on the next file-input click

  window.addEventListener('message', async (e) => {
    if (e.source !== window) return;
    const d = e.data;
    if (!d || d.__acsFiller !== true) return;

    if (d.type === 'queueFile') {
      try {
        const blob = await (await fetch(d.file.dataUrl)).blob();
        queued = new File([blob], d.file.name, { type: d.file.mime || blob.type });
        window.postMessage({ __acsFiller: true, type: 'queueAck', ok: true }, '*');
      } catch (err) {
        queued = null;
        window.postMessage({ __acsFiller: true, type: 'queueAck', ok: false, error: String(err) }, '*');
      }
    } else if (d.type === 'clearQueue') {
      queued = null;
    }
  });

  const origClick = HTMLInputElement.prototype.click;
  HTMLInputElement.prototype.click = function () {
    if (this.type === 'file' && queued) {
      try {
        const dt = new DataTransfer();
        dt.items.add(queued);
        this.files = dt.files;
        queued = null;
        this.dispatchEvent(new Event('input', { bubbles: true }));
        this.dispatchEvent(new Event('change', { bubbles: true }));
        return; // suppress the native file dialog
      } catch (err) {
        queued = null;
        // fall through to the real click if injection failed
      }
    }
    return origClick.apply(this, arguments);
  };
})();
