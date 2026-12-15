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
          const iframe = document.createElement('iframe');
          iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(id)}?autoplay=1&rel=0`;
          iframe.title = this.dataset.videoTitle || 'Video tutorial';
          iframe.loading = 'eager';
          iframe.allow = 'accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share';
          iframe.allowFullscreen = true;
          iframe.referrerPolicy = 'strict-origin-when-cross-origin';
          const frame = this.querySelector('[data-kit-video-frame]') || this;
          frame.innerHTML = '';
          frame.appendChild(iframe);
        });
      }
    }
  );
}
