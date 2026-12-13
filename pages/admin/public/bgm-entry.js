// Add the new screen without replacing the recovered React admin application.
function attach() {
  let admin = false;
  try { const token = localStorage.getItem('lg_admin_jwt'); const part = token?.split('.')[1]; admin = part && JSON.parse(atob(part.replace(/-/g, '+').replace(/_/g, '/'))).role === 'ADMIN'; } catch {}
  const existing = document.getElementById('bgm-management-link');
  if (!admin) { existing?.remove(); return; }
  if (existing) return;
  const audio = [...document.querySelectorAll('button')].find(button => button.textContent.trim() === 'Audio & Quảng cáo');
  if (!audio) return;
  const link = document.createElement('a'); link.id = 'bgm-management-link'; link.href = '/bgm.html'; link.textContent = 'Nhạc nền theo lịch'; link.className = audio.className; link.style.display = 'block';
  audio.after(link);
}
new MutationObserver(attach).observe(document.body, { childList: true, subtree: true });
window.addEventListener('storage', attach);
attach();
