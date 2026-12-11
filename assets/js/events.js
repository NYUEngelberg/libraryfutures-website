// Events page: show the next three events that haven't happened yet.
// Cards start hidden; dates are compared as YYYY-MM-DD text in the visitor's own time zone,
// so an event still counts as upcoming on its own day.
window.addEventListener('DOMContentLoaded', () => {
  const box = document.getElementById('upcoming-events');
  if (!box) return;
  const now = new Date();
  const today = [now.getFullYear(), now.getMonth() + 1, now.getDate()].map((n) => String(n).padStart(2, '0')).join('-');
  const next = Array.from(box.children)
    .filter((card) => card.dataset.eventStart && card.dataset.eventStart >= today)
    .slice(0, 3);
  next.forEach((card) => card.classList.remove('hidden'));

  if (next.length === 0) {
    const p = document.createElement('p');
    p.classList.add('my-8', 'md:col-span-4');
    p.innerHTML = 'No upcoming events right now. <a class="link font-bold" href="#all-events">Browse all past events</a>, many with recordings.';
    box.appendChild(p);
  }
});
