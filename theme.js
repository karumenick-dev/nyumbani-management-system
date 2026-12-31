// Light / dark mode. Loaded in <head> so the page never flashes the wrong colours.
(function () {
    const root = document.documentElement;
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (e) { /* storage blocked */ }

    // Until the button is used, follow the device's setting
    const dark = saved ? saved === 'dark' : Boolean(window.matchMedia?.('(prefers-color-scheme: dark)').matches);
    root.dataset.theme = dark ? 'dark' : 'light';

    document.addEventListener('DOMContentLoaded', () => {
        const button = document.getElementById('theme-btn');
        const label = () => { button.textContent = root.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode'; };
        label();
        button.addEventListener('click', () => {
            root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* storage blocked */ }
            label();
        });
    });
})();