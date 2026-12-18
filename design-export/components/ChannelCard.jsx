/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
export function ChannelCard() {
  return (
    <div className="relative m-0 p-0 font-roboto [border:1px_solid_rgba(255,255,255,0.05)] rounded-[14px] overflow-hidden bg-[rgba(12,12,12,0.85)]">
      <div className="relative m-0 p-0 font-roboto h-[110px] [background-image:linear-gradient(135deg,#7c3aed,#312e81)] flex items-center justify-center text-[30px]">
        <div className="whitespace-pre-wrap">📺</div>
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-[30px] h-[30px] rounded-[50%] flex items-center justify-center text-[12px] text-[color:#fff] absolute left-2 bottom-2 [border:1px_solid_rgba(255,255,255,0.25)] bg-[#dc2626]">A</div>
      </div>
      <div className="relative m-0 p-[10px_12px] font-roboto flex flex-col gap-2">
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[13px] font-semibold text-[color:#fff]">Arte</div>
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373]">42 vidéos</div>
        <div className="relative m-0 p-0 font-roboto flex gap-1.5">
          <button className="whitespace-nowrap m-0 p-[5px_12px] font-roboto rounded-[999px] text-[11px] font-semibold [border:none] text-[color:#fff] bg-[#2563eb]">📥 Télécharger</button>
          <button className="whitespace-nowrap m-0 p-[5px_12px] font-roboto rounded-[999px] text-[11px] font-semibold [border:none] text-[color:#fff] bg-[#059669]">+ File</button>
          <button className="whitespace-nowrap m-0 p-[5px_12px] font-roboto rounded-[999px] text-[11px] font-semibold [border:none] text-[color:#171717] bg-[#eab308]">★ Suivi</button>
        </div>
      </div>
    </div>
  );
}
