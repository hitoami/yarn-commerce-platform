/* 点击封面图后再挂载 YouTube 无追踪 iframe，避免首屏加载第三方脚本与播放器 */
if (!customElements.get('yarn-kit-video')) {
  customElements.define(
    'yarn-kit-video',
    class YarnKitVideo extends HTMLElement {
      connectedCallback() {
        const trigger = this.querySelector('[data-kit-video-play]');
        if (!trigger || trigger.dataset.bound) return;
        trigger.dataset.bound = 'true';
        trigger.addEventListener('click', () => {
          const id = this.dataset.videoId;
          if (!id || !/^[A-Za-z0-9_-]{6,20}$/.test(id)) return;
          const frame = this.querySelector('[data-kit-video-frame]') || this;
          if (frame.querySelector?.('iframe')) return;
          const iframe = document.createElement('iframe');
          iframe.className = 'js-youtube';
          iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0&playsinline=1`;
          iframe.title = this.dataset.videoTitle || 'Video tutorial';
          iframe.loading = 'eager';
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          iframe.allowFullscreen = true;
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          if (iframe.style && typeof iframe.addEventListener === 'function') {
            let settled = false;
            iframe.style.opacity = '0';
            iframe.style.pointerEvents = 'none';
            iframe.style.transition = 'opacity 180ms ease';
            const reveal = (event) => {
              if (settled) return;
              clearTimeout(fallbackTimer);
              iframe.style.opacity = '1';
              iframe.style.pointerEvents = '';
              if (event?.type === 'load') {
                settled = true;
                trigger.remove?.();
                iframe.focus?.({ preventScroll: true });
              }
            };
            const fallbackTimer = setTimeout(reveal, 2500);
            iframe.addEventListener('load', reveal, { once: true });
            iframe.addEventListener(
              'error',
              () => {
                if (settled) return;
                settled = true;
                clearTimeout(fallbackTimer);
                iframe.remove?.();
              },
              { once: true }
            );
            frame.appendChild(iframe);
          } else {
            frame.innerHTML = '';
            frame.appendChild(iframe);
          }
        });
      }
    }
  );
}
