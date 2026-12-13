try {
  const savedTheme = localStorage.getItem('cantina-theme');
  if (savedTheme === 'light' || savedTheme === 'dark') document.documentElement.dataset.theme = savedTheme;
} catch {
  // The operating system theme still applies when storage is unavailable.
}
