import Accounts from './Users/Accounts.jsx';
import { changeTheme } from './Components/Theme.jsx';

function App() {

  return (
    <>

    <Accounts />

      <li className="cursor-pointer px-2 transition-all duration-300 mt-[-1px]" onClick={changeTheme}>
            <button
              className="text-center bg-[var(--color-loading)] w-48 rounded-2xl h-14 relative text-black text-1xl font-semibold group"
              type="button">
              <div className="text-[20px] bg-[var(--color-bg)] text-[var(--color-text)] rounded-xl h-12 w-1/4 flex items-center justify-center absolute left-1 top-[4px] group-hover:w-[184px] z-10 duration-500 active:scale-90">
                <i className="fa-solid fa-paint-roller"></i>
              </div>
              <p className="translate-x-2 text-[var(--color-text)]">ផ្លាសប្ដូរពណ៌</p>
            </button>
          </li>

    </>
  )
}

export default App
