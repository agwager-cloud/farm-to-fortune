export function mountUi(className, html) {
  const root = document.getElementById("ui-root");
  const element = document.createElement("section");
  element.className = className;
  element.innerHTML = html;
  root.appendChild(element);
  return element;
}

export function removeUi(element) {
  element?.remove();
}

export function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

export function formatMoney(value) {
  const rounded = Math.round(Number(value) || 0);
  return `$${rounded.toLocaleString("en-AU")}`;
}

export function formatTime(milliseconds) {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1000));
  const minutes = Math.floor(seconds / 60);
  return `${minutes}:${String(seconds % 60).padStart(2, "0")}`;
}
