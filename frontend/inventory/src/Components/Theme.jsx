const themes = ["black", "white", "default"];

function changeTheme() {
    const currentTheme = localStorage.getItem("theme");
    const currentIndex = themes.indexOf(currentTheme);
    const newIndex = (currentIndex + 1) % themes.length;
    const newTheme = themes[newIndex];

    document.body.classList.remove(...themes.map(theme => `${theme}-mode`));
    document.body.classList.add(`${newTheme}-mode`);

    localStorage.setItem("theme", newTheme);
}

function applyTheme() {
    const savedTheme = localStorage.getItem("theme");

    document.body.classList.remove(...themes.map(theme => `${theme}-mode`));
    if (themes.includes(savedTheme)) {
        document.body.classList.add(`${savedTheme}-mode`);
    } else {
    }
}

applyTheme();

export { changeTheme, applyTheme };