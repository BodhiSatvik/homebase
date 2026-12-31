// Puts the last colour on the page before it is painted, so a start by night is never a light page. A file of its own, because the page allows no inline script.
document.documentElement.dataset.colour = localStorage.getItem('colour') ?? 'mist';
