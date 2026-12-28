import { VscLoading } from "react-icons/vsc";

export function LoadingState() {
  return (
    <div
      role="status"
      className="flex h-full flex-col items-center justify-center gap-4 text-sm text-zinc-300"
    >
      <VscLoading className="animate-spin text-accent motion-reduce:animate-none" size={32} />
      Preparing the diagram…
    </div>
  );
}
