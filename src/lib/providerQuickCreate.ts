const event = 'galactrix:new-provider';
let pending = false;

export function requestProviderQuickCreate() {
  pending = true;
  window.dispatchEvent(new Event(event));
}

// A shortcut can arrive before the lazy Telescope screen has mounted.
export function subscribeProviderQuickCreate(open: () => void) {
  function consume() {
    if (!pending) return;
    pending = false;
    open();
  }
  window.addEventListener(event, consume);
  consume();
  return () => window.removeEventListener(event, consume);
}
