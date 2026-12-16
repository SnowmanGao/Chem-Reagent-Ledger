// Optional enhancement. The host only provides data-preview attributes.
const key = 'chemlog.inspector.enabled';
const toggle = document.createElement('button');
toggle.id = 'inspectorToggle';
toggle.className = 'icon-button';
toggle.type = 'button';
toggle.setAttribute('aria-label', '悬浮信息卡');
toggle.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true">
  <path d="M2 12q4-8 10-8t10 8q-4 8-10 8T2 12Z"/>
  <circle cx="12" cy="12" r="3.4"/>
  <path class="eye-slash" d="M3 3l18 18"/>
</svg>`;
document.querySelector('.utilities').insertBefore(toggle, document.getElementById('help'));

const panel = document.createElement('aside');
panel.id = 'inspector';
panel.hidden = true;
panel.setAttribute('aria-hidden', 'true');
const content = document.createElement('div');
content.className = 'inspector-content';
panel.append(content);
content.innerHTML = `
  <svg class="pixel-batch" viewBox="0 0 16 16" aria-hidden="true">
    <path fill="#271828" d="M1 1h14v14H1z"/>
    <path fill="#af693b" d="M2 2h12v12H2z"/>
    <path fill="#ffce80" d="M2 2h12v1H2zM2 3h1v10H2z"/>
    <path fill="#693623" d="M3 13h11v1H3zM13 3h1v10h-1zM3 7h10v1H3z"/>
    <path fill="#de914c" d="M4 4h8v2H4zM4 9h8v3H4z"/>
    <path fill="#ffe5af" d="M7 4h2v1H7zM7 9h2v1H7z"/>
  </svg>
  <svg class="pixel-chemical" viewBox="0 0 16 16" aria-hidden="true">
    <path fill="#262033" d="M5 0h6v4h-1v2h2v1h1v1h1v5h-1v1h-1v1H4v-1H3v-1H2V8h1V7h1V6h2V4H5z"/>
    <path fill="#d49260" d="M6 1h4v2H6z"/>
    <path fill="#bce3ed" d="M5 3h6v1h-1v3h2v1h1v5h-1v1H4v-1H3V8h1V7h2V4H5z"/>
    <path fill="#6595ae" d="M9 4h1v3H9zM12 8h1v5h-1zM4 13h8v1H4z"/>
    <path fill="#2985d9" d="M4 9h8v4H4z"/>
    <path fill="#45d9ef" d="M4 9h8v1h-2v2H5v-1H4z"/>
    <path fill="#fff" d="M5 7h2v1H5zM4 8h1v3H4zM7 4h1v2H7zM5 3h5v1H5z"/>
  </svg>
  <div><strong></strong><em></em></div>`;
document.querySelector('.topbar').append(panel);

// Measure the unconstrained content so a resizing panel never reflows its text.
const sizeObserver = new ResizeObserver(([entry]) => {
  if (panel.hidden) return;
  const box = entry.borderBoxSize[0];
  panel.style.width = box.inlineSize + 'px';
  panel.style.height = box.blockSize + 'px';
});
sizeObserver.observe(content);

let current;
let touchPreview = false;
let pointerType;
function hide() {
  current = null;
  touchPreview = false;
  panel.hidden = true;
}

function inspect(target) {
  if (!target || document.querySelector('dialog[open]')) return hide();
  if (current === target) return;
  current = target;
  panel.dataset.kind = target.dataset.preview;
  panel.querySelector('strong').textContent = target.dataset.previewName;
  panel.querySelector('em').textContent = target.dataset.previewDetail;
  panel.hidden = false;
}

function hover(event) {
  if (event.pointerType === 'touch') return;
  // A closing dialog can expose a new hover target under a stationary pointer.
  if (event.type === 'pointerover' && current && document.activeElement.matches('[data-preview-focus]')) return;
  touchPreview = false;
  inspect(event.target.closest('[data-preview]'));
}

function setEnabled(enabled) {
  toggle.setAttribute('aria-pressed', String(enabled));
  toggle.title = (enabled ? '关闭' : '开启') + '悬浮信息卡';
  if (!enabled) {
    hide();
    document.removeEventListener('pointerover', hover);
    document.removeEventListener('pointermove', hover);
    return;
  }
  document.addEventListener('pointerover', hover);
  document.addEventListener('pointermove', hover);
}

let enabled = true;
try {
  enabled = localStorage.getItem(key) !== 'false';
} catch { /* The control also works for this session alone. */ }
setEnabled(enabled);
toggle.onclick = () => {
  enabled = !enabled;
  setEnabled(enabled);
  try {
    localStorage.setItem(key, String(enabled));
  } catch { /* Storage can be disabled by browser settings. */ }
};
document.documentElement.addEventListener('pointerleave', event => {
  if (event.pointerType !== 'touch') hide();
});
document.addEventListener('pointerdown', event => {
  pointerType = event.pointerType;
  if (pointerType !== 'touch') hide();
});
document.addEventListener('click', event => {
  // Some touch browsers dispatch click as a MouseEvent without pointerType.
  if (!enabled || !event.detail || (event.pointerType || pointerType) !== 'touch') return;
  const target = event.target.closest('[data-preview]');
  const action = event.target.closest('button, a, [role="option"]');
  if (!target || target === current || (action && target.contains(action))) return hide();
  inspect(target);
  touchPreview = current === target;
}, true);
document.addEventListener('scroll', () => {
  if (touchPreview) hide();
  else if (current && !current.contains(document.activeElement)) {
    inspect(document.querySelector('[data-preview]:hover'));
  }
}, true);
document.addEventListener('focusin', event => {
  if (enabled && event.target.matches('[data-preview-focus]')) inspect(event.target.closest('[data-preview]'));
});
document.addEventListener('focusout', event => {
  if (event.target.matches('[data-preview-focus]') && current?.contains(event.target)) hide();
});
document.addEventListener('keydown', hide);
window.addEventListener('blur', hide);
