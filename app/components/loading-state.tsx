import { VscDebugStop } from "react-icons/vsc";
import { useArchitect } from "../lib/context/architect-context";
import styles from "./loading-state.module.css";

const nodes = [
  { x: 84, y: 76, icon: "M-10 -8H10V8H-10ZM-10 -3H10" },
  {
    x: 276,
    y: 76,
    icon: "M-9 -6a9 4 0 1 0 18 0a9 4 0 1 0-18 0v12a9 4 0 0 0 18 0V-6M-9 0a9 4 0 0 0 18 0",
  },
  { x: 84, y: 172, icon: "M0-10 11-5 0 0-11-5ZM-11 0 0 5 11 0M-11 5 0 10 11 5" },
  { x: 276, y: 172, icon: "M-9 -7H-6M-1 -7H9M-9 0H-6M-1 0H9M-9 7H-6M-1 7H9" },
];

function Server({ core = false, icon }: { core?: boolean; icon?: string }) {
  return (
    <g stroke={core ? "var(--color-accent)" : "#757575"}>
      <path fill={core ? "#542405" : "#292929"} d="M-30 0v-11L0 4v11Z" />
      <path fill={core ? "#311708" : "#171717"} d="M30 0v-11L0 4v11Z" />
      <path fill={core ? "#45200a" : "#222"} d="M0-26 30-11 0 4-30-11Z" />
      <path stroke="#ff9548" strokeWidth="2" d="M-23-2l2 1m4 2 2 1" />
      <path d="M16 1l8-4" />
      {icon && (
        <path
          transform="matrix(1 .5 -1 .5 0 -11)"
          d={icon}
          stroke={core ? "#ffad6b" : "#e0e0e0"}
          strokeWidth="2"
        />
      )}
    </g>
  );
}

export function LoadingState() {
  const { agentState, stop } = useArchitect();
  return (
    <div
      role="status"
      className="flex h-full flex-col items-center justify-center gap-4 bg-[radial-gradient(ellipse_at_center,#23170c80,transparent_60%)] px-5"
    >
      <svg
        viewBox="0 0 360 212"
        fill="none"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
        className="max-h-[55dvh] w-full max-w-[24rem]"
        aria-hidden="true"
      >
        <path
          stroke="#554333"
          strokeDasharray="3 6"
          d="M28 124 180 48 332 124 180 200ZM28 120v8m304-8v8M176 48h8m-8 152h8"
        />
        {nodes.map(({ x, y, icon }, i) => {
          const link = `M${x} ${y}L180 124`;
          return (
            <g key={icon}>
              <path d={link} stroke="#814016" />
              <path
                className={styles.signal}
                d={link}
                stroke="#ff923b"
                strokeWidth="3"
                style={{ animationDelay: `${i * 0.25}s` }}
              />
              <g transform={`translate(${x} ${y})`}>
                <path stroke="#51463d" d="M0-16 36 2 0 20-36 2Z" />
                <g className={styles.node} style={{ animationDelay: `${i * 0.16}s` }}>
                  <Server icon={icon} />
                </g>
              </g>
            </g>
          );
        })}
        <g transform="translate(180 124) scale(1.4)">
          {[0, 1, 2].map((level) => (
            <g key={level} transform={`translate(0 ${-level * 15})`}>
              <g className={styles.layer}>
                <Server core icon={level === 2 ? "M-9-9H9V9H-9ZM-4-4H4V4H-4Z" : undefined} />
              </g>
            </g>
          ))}
        </g>
      </svg>
      <span className="text-lg font-semibold tracking-tight">Building your diagram</span>
      {agentState === "generating" && (
        <button
          type="button"
          onClick={stop}
          className="flex items-center gap-1 rounded-lg border border-white/15 px-3 py-2 text-sm text-zinc-300 hover:bg-white/5 md:hidden"
        >
          <VscDebugStop /> Stop
        </button>
      )}
    </div>
  );
}
