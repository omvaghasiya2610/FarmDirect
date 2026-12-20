/**
 * Accessible form validation helper based on modern web guidance:
 * - Syncs aria-invalid and links error message IDs into aria-describedby ONLY while invalid.
 * - Provides :user-invalid fallback for older browsers via WeakMap interaction tracking.
 * - Announces blur/change errors via a single shared polite live region.
 */
export function attachAccessibleValidation(formElement) {
  if (!formElement) return () => {};

  const supportsUserInvalid =
    typeof CSS !== 'undefined' && CSS.supports('selector(:user-invalid)');

  const dirtyState = new WeakMap();
  const flagged = new WeakSet();
  const announced = new WeakSet();

  let announcer = document.getElementById('fd-form-announcer');
  if (!announcer) {
    announcer = document.createElement('div');
    announcer.id = 'fd-form-announcer';
    announcer.setAttribute('aria-live', 'polite');
    announcer.className = 'visually-hidden';
    document.body.appendChild(announcer);
  }

  let announceTimer = null;
  let announcedField = null;

  const linkError = (el, shown) => {
    const errorId = el.dataset.error;
    if (!errorId) return;
    const ids = (el.getAttribute('aria-describedby') || '')
      .split(/\s+/)
      .filter((id) => id && id !== errorId);
    if (shown) ids.push(errorId);
    if (ids.length) {
      el.setAttribute('aria-describedby', ids.join(' '));
    } else {
      el.removeAttribute('aria-describedby');
    }
  };

  const announceError = (el) => {
    const errorEl = el.dataset.error ? document.getElementById(el.dataset.error) : null;
    if (!errorEl) return;
    const labelText = el.labels?.[0]?.textContent?.replace(/\*/g, '').trim();
    const msg = errorEl.textContent?.replace(/\s+/g, ' ').trim();
    if (!msg) return;
    clearTimeout(announceTimer);
    announcer.textContent = '';
    announcedField = el;
    announceTimer = setTimeout(() => {
      announcer.textContent = labelText ? `${labelText}: ${msg}` : msg;
    }, 450);
  };

  const syncControl = (el, announce = false) => {
    if (!el.matches?.('input, select, textarea')) return;

    let isInvalid = false;
    if (supportsUserInvalid) {
      isInvalid = el.matches(':user-invalid');
    } else {
      const state = dirtyState.get(el);
      isInvalid = Boolean(state?.hasBlurred && !el.validity.valid);
      el.classList.toggle('user-invalid-fallback', isInvalid);
      el.classList.toggle('user-valid-fallback', Boolean(state?.hasBlurred && el.validity.valid));
    }
    el.closest('.field-group')?.classList.toggle('user-invalid-parent', isInvalid);

    if (isInvalid) {
      if (announce && !announced.has(el)) {
        announceError(el);
        announced.add(el);
      }
      el.setAttribute('aria-invalid', 'true');
      linkError(el, true);
      flagged.add(el);
    } else if (flagged.has(el) || el.getAttribute('aria-invalid') !== 'true') {
      el.setAttribute('aria-invalid', 'false');
      linkError(el, false);
      flagged.delete(el);
      announced.delete(el);
      if (announcedField === el) {
        clearTimeout(announceTimer);
        announcer.textContent = '';
      }
    }
  };

  // Initialize controls at aria-invalid="false"
  formElement.querySelectorAll('input, select, textarea').forEach((el) => {
    if (!el.hasAttribute('aria-invalid')) {
      el.setAttribute('aria-invalid', 'false');
    }
  });

  const onBlur = (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasBlurred = true;
    dirtyState.set(el, state);
    syncControl(el, true);
  };

  const onInput = (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasInteracted = true;
    dirtyState.set(el, state);
    if (el.hasAttribute('aria-invalid')) {
      syncControl(el, false);
    }
  };

  const onChange = (e) => {
    const el = e.target;
    if (!el.matches?.('input, select, textarea')) return;
    const state = dirtyState.get(el) || { hasInteracted: false, hasBlurred: false };
    state.hasBlurred = true;
    dirtyState.set(el, state);
    syncControl(el, true);
  };

  const onInvalid = (e) => {
    const el = e.target;
    const state = dirtyState.get(el) || { hasInteracted: true, hasBlurred: true };
    state.hasInteracted = true;
    state.hasBlurred = true;
    dirtyState.set(el, state);
    announced.add(el);
    syncControl(el, false);
  };

  formElement.addEventListener('blur', onBlur, true);
  formElement.addEventListener('input', onInput);
  formElement.addEventListener('change', onChange, true);
  formElement.addEventListener('invalid', onInvalid, true);

  return () => {
    clearTimeout(announceTimer);
    formElement.removeEventListener('blur', onBlur, true);
    formElement.removeEventListener('input', onInput);
    formElement.removeEventListener('change', onChange, true);
    formElement.removeEventListener('invalid', onInvalid, true);
  };
}

/**
 * Validates all form controls on submit and focuses the first invalid control.
 */
export function validateAndFocusForm(formElement) {
  if (!formElement) return false;
  const controls = [...formElement.querySelectorAll('input, select, textarea')];
  let firstInvalid = null;

  for (const control of controls) {
    if (!control.checkValidity()) {
      control.dispatchEvent(new Event('invalid', { bubbles: false, cancelable: true }));
      if (!firstInvalid) firstInvalid = control;
    }
  }

  if (firstInvalid) {
    firstInvalid.focus();
    return false;
  }
  return true;
}
