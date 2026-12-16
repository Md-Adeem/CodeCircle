try { const t=localStorage.getItem('codecircle-theme'); document.documentElement.classList.toggle('dark',t==='dark'||(t!=='light'&&matchMedia('(prefers-color-scheme: dark)').matches)); } catch {}
