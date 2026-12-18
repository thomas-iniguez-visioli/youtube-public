/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
export function ChannelRow() {
  return (
    <div className="relative m-0 p-[12px_16px] font-roboto flex items-center gap-3.5 [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] mb-2.5 bg-[rgba(12,12,12,0.85)]">
      <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-11 h-11 rounded-[50%] [background-image:linear-gradient(135deg,#7c3aed,#312e81)] flex items-center justify-center font-bold text-[16px] text-[color:#fff] [border:1px_solid_rgba(255,255,255,0.15)] shrink-0">A</div>
      <div className="relative m-0 p-0 font-roboto">
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[14px] font-semibold text-[color:#fff]">Arte</div>
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373] mt-0.5">42 nouvelles vidéos • dernière synchro il y a 2 h</div>
      </div>
      <div className="relative m-0 p-0 font-roboto flex-1"></div>
      <button className="whitespace-nowrap m-0 p-[6px_14px] font-roboto rounded-[999px] text-[11.5px] font-semibold [border:none] text-[color:#fff] bg-[#2563eb]">📥 Télécharger</button>
      <button className="whitespace-nowrap m-0 p-[6px_14px] font-roboto rounded-[999px] text-[11.5px] font-semibold [border:none] text-[color:#fff] bg-[#059669]">+ File</button>
      <button className="whitespace-nowrap m-0 p-[6px_14px] font-roboto rounded-[999px] text-[11.5px] font-semibold [border:1px_solid_rgba(239,68,68,0.4)] text-[color:#f87171] bg-[transparent]">✖ Retirer</button>
    </div>
  );
}
