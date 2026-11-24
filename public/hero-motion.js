const toggle = document.querySelector('.hero-motion-toggle');
const artwork = toggle.closest('.hero-art');

toggle.addEventListener('click', () => {
  const pause = artwork.dataset.motion !== 'paused';
  artwork.dataset.motion = pause ? 'paused' : 'playing';
  toggle.setAttribute('aria-pressed', String(pause));
});

artwork.dataset.motion = 'entering';
toggle.hidden = false;
