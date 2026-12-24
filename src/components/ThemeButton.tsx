/** Switches between light and dark. The script in Page.astro does the work, and the styles show
 *  the half that applies, so it is the same on the home page, React or not. */
export default function ThemeButton() {
  return (
    <button className="theme" type="button">
      <span className="to-dark" title="Dark mode"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M16.8 12.2A7.2 7.2 0 0 1 7.8 3.2a7.2 7.2 0 1 0 9 9Z" /></svg><span className="hide">Switch to dark mode</span></span>
      <span className="to-light" title="Light mode"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 6.5a3.5 3.5 0 1 0 0 7 3.5 3.5 0 0 0 0-7ZM10 1.8v1.7M10 16.5v1.7M1.8 10h1.7M16.5 10h1.7M4.2 4.2l1.2 1.2M14.6 14.6l1.2 1.2M15.8 4.2l-1.2 1.2M5.4 14.6l-1.2 1.2" /></svg><span className="hide">Switch to light mode</span></span>
    </button>
  );
}
