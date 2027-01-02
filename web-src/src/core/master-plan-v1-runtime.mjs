/* ==========================================================================
   Halaqati Web — Unified Master Plan V1 Runtime Enhancer
   Lightweight, non-destructive enhancer using ui-bus.mjs (G13) for:
   - V06: StudentHome HalaqatiAmbient layer & is-tathbit class synchronization
   - V07: Recitation 3-step panel.inert sync & keyboard-safe sticky footer
   ========================================================================== */
import { onUiMount } from './ui-bus.mjs';

function syncV06StudentHome() {
  const hero = document.querySelector('.p1-student-hero');
  if (!hero) return;
  if (!hero.querySelector('.p1-ambient')) {
    const ambient = document.createElement('div');
    ambient.className = 'p1-ambient';
    ambient.dataset.layer = 'HalaqatiAmbient';
    ambient.setAttribute('aria-hidden', 'true');
    hero.prepend(ambient);
  }
  const metaText = hero.querySelector('.p1-hero-meta')?.textContent || '';
  const isTathbit = metaText.includes('التثبيت');
  hero.classList.toggle('is-tathbit', isTathbit);
  const grid = hero.parentElement?.querySelector('.p1-kpi-grid');
  if (grid) grid.classList.toggle('is-tathbit', isTathbit);
}

function syncV07RecitationSheet() {
  const panels = document.querySelectorAll('[data-p2-step-panel]');
  panels.forEach((panel) => {
    const hidden = panel.hidden || panel.getAttribute('aria-hidden') === 'true';
    panel.inert = hidden;
    if (hidden) panel.setAttribute('inert', '');
    else panel.removeAttribute('inert');
  });

  const dlg = document.querySelector('.p2-step-bar')?.closest('[role="dialog"], .nx-dlg, dialog');
  if (!dlg) return;
  const footer = dlg.querySelector('.nx-dlg-actions, .nx-dlg-foot, .dlg-actions, footer');
  if (footer && !footer.classList.contains('p2-sticky-footer')) {
    footer.classList.add('p2-sticky-footer');
    const syncKbInset = () => {
      if (!dlg.isConnected) {
        window.visualViewport?.removeEventListener('resize', syncKbInset);
        window.visualViewport?.removeEventListener('scroll', syncKbInset);
        return;
      }
      const vv = window.visualViewport;
      if (!vv) return;
      const kb = Math.max(0, Math.round(window.innerHeight - (vv.height + vv.offsetTop)));
      footer.style.setProperty('--p2-kb-inset', `${kb}px`);
    };
    window.visualViewport?.addEventListener('resize', syncKbInset, { passive: true });
    window.visualViewport?.addEventListener('scroll', syncKbInset, { passive: true });
    syncKbInset();
  }
}

export function installMasterPlanV1Runtime() {
  if (typeof window === 'undefined' || typeof document === 'undefined') return;
  let raf = 0;
  const run = () => {
    if (raf) return;
    raf = requestAnimationFrame(() => {
      raf = 0;
      syncV06StudentHome();
      syncV07RecitationSheet();
    });
  };
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', run, { once: true });
  } else {
    run();
  }
  onUiMount('student-home', run);
  onUiMount('recitation-sheet', run);
  window.addEventListener('halaqati:ready', run);
}

installMasterPlanV1Runtime();
