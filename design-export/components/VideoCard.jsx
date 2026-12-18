/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
export function VideoCard() {
  return (
    <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden flex flex-col bg-[rgba(12,12,12,0.85)]">
      <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#334155,#0f172a)] flex items-center justify-center text-[30px]">
        <div className="whitespace-pre-wrap">🎮</div>
        <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-mono absolute left-2 bottom-2 text-[color:#e5e5e5] text-[10px] rounded-[5px] bg-[rgba(0,0,0,0.8)]">12:04</span>
        <span className="whitespace-pre-wrap m-0 p-[2px_6px] font-roboto absolute right-2 bottom-2 [border:1px_solid_#404040] text-[color:#d4d4d4] text-[9px] rounded-[4px] font-semibold bg-[rgba(23,23,23,0.9)]">📦 zip</span>
      </div>
      <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-1.5 flex-1">
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff] leading-[1.3]">Top 10 des jeux de 2026</div>
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">Joueur du Dimanche • 1,2 M vues</div>
      </div>
    </div>
  );
}
