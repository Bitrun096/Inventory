import logo from '../assets/ume_logo.png';


export default function Loading() {
  return (
    <div className="  bg-gradient-to-br from-[var(--background-color)] to-[var(--second-background-color)] h-[100vh]  w-full flex items-center justify-center z-[100] fixed top-0 left-0 right-0 bottom-0">
      <div className="flex flex-col items-center justify-center gap-2">
        <img src={logo} className="w-30 h-30" alt="Logo" />
        <div className="relative flex justify-center items-center overflow-hidden select-none text-[6em]  text-[var(--text-color)] w-[7.3em] h-[1em] drop-shadow-[0_0_0.05em_#ffffff40]" style={{ filter: 'drop-shadow(0 0 0.05em #ffffff40)' }}>
          {/* Text segments */}
          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(0%_0%,11.11%_0%,11.11%_100%,0%_100%)] text-[0.2em] -ml-[2.1em] opacity-60">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-white via-[#aaaaaa] to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:4%_7%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(11.11%_0%,22.22%_0%,22.22%_100%,11.11%_100%)] text-[0.25em] -ml-[0.98em] opacity-70">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-white via-[#aaaaaa] to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:9%_13%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(22.22%_0%,33.33%_0%,33.33%_100%,22.22%_100%)] text-[0.3077em] -ml-[0.33em] opacity-80">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-white via-[#aaaaaa] to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:15%_18%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(33.33%_0%,44.44%_0%,44.44%_100%,33.33%_100%)] text-[0.3636em] -ml-[0.05em] opacity-90">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-white via-[#aaaaaa] to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:20%_23%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(44.44%_0%,55.55%_0%,55.55%_100%,44.44%_100%)] text-[0.4em] ml-0 opacity-100">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(55.55%_0%,66.66%_0%,66.66%_100%,55.55%_100%)] text-[0.3636em] ml-[0.05em] opacity-90">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-[#aaaaaa] via-white to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:29%_32%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(66.66%_0%,77.77%_0%,77.77%_100%,66.66%_100%)] text-[0.3077em] ml-[0.33em] opacity-80">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-[#aaaaaa] via-white to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:34%_37%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(77.77%_0%,88.88%_0%,88.88%_100%,77.77%_100%)] text-[0.25em] ml-[0.98em] opacity-70">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-[#aaaaaa] via-white to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:39%_42%]">
              University of Management and Economics
            </span>
          </div>

          <div className="absolute flex items-center justify-center text-center whitespace-nowrap overflow-hidden [clip-path:polygon(88.88%_0%,100%_0%,100%_100%,88.88%_100%)] text-[0.2em] ml-[2.1em] opacity-60">
            <span className="animate-[scrolling_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite,shadow_2s_cubic-bezier(0.1,0.6,0.9,0.4)_infinite] bg-gradient-to-r from-[#aaaaaa] via-white to-transparent bg-[length:200%_auto] bg-clip-text text-transparent [background-position:45%_48%]">
              University of Management and Economics
            </span>
          </div>

          {/* Line animation */}
          <div className="relative flex items-center justify-center overflow-hidden h-[0.10em] w-[3em] mt-[0.9em] rounded-[0.05em] shadow-[var(--second-background-color)_0_0_0.1em]">
            <div className="absolute h-full w-full bg-[var(--second-background-color)]"></div>
            <div className="absolute h-full w-full bg-[var(--background-color)] rounded-[0.09em] animate-[wobble_2s_cubic-bezier(0.5,0.8,0.5,0.2)_infinite]"></div>
          </div>
        </div>
      </div >
    </div>

  );
}