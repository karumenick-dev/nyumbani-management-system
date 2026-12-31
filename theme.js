// Light / dark mode. Loaded in <head> so the page never flashes the wrong colours.
// The app starts in light mode. Dark is remembered only until the next sign-in.
(function () {
    const root = document.documentElement;
    let saved = null;
    try { saved = localStorage.getItem('theme'); } catch (e) { /* storage blocked */ }
    root.dataset.theme = saved === 'dark' ? 'dark' : 'light';

    const label = () => {
        const button = document.getElementById('theme-btn');
        if (button) button.textContent = root.dataset.theme === 'dark' ? 'Light mode' : 'Dark mode';
    };

    // Called whenever the login screen is shown
    window.resetTheme = () => {
        try { localStorage.removeItem('theme'); } catch (e) { /* storage blocked */ }
        root.dataset.theme = 'light';
        label();
    };

    document.addEventListener('DOMContentLoaded', () => {
        label();
        document.getElementById('theme-btn').addEventListener('click', () => {
            root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
            try { localStorage.setItem('theme', root.dataset.theme); } catch (e) { /* storage blocked */ }
            label();
        });
    });
})();