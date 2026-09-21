// GIF previews in the shop and the inventory weigh megabytes apiece, so until one
// arrives its <img> is just an empty hole in the grid. The stylesheet keeps a
// shimmer behind every preview; this switches it off the moment the picture is
// really there, so the animation does not keep running under loaded images.
(() => {
  const SELECTOR = 'img.pw-gif-skeleton';

  function settle(image, failed) {
    image.classList.add(failed ? 'is-failed' : 'is-loaded');
  }

  function watch(image) {
    if (image.dataset.skeletonWatched) return;
    image.dataset.skeletonWatched = '1';
    // A cached image can already be complete before this script runs, and then no
    // load event is ever going to come — it would shimmer forever.
    if (image.complete) {
      settle(image, !image.naturalWidth);
      return;
    }
    image.addEventListener('load', () => settle(image, false), {once: true});
    image.addEventListener('error', () => settle(image, true), {once: true});
  }

  function start() {
    document.querySelectorAll(SELECTOR).forEach(watch);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', start);
  } else {
    start();
  }
})();
