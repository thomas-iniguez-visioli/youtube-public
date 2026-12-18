/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
export function AppNav() {
  return (
    <div className="relative m-0 p-[12px_24px] font-roboto [border-bottom:1px_solid_rgba(255,255,255,0.06)] flex items-center justify-between gap-4 bg-[rgba(5,5,5,0.85)]">
      <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5">
        <div className="whitespace-pre-wrap m-0 p-0 font-roboto w-[34px] h-[34px] rounded-[9px] flex items-center justify-center text-[16px] text-[color:#fff] bg-[#dc2626]">▶</div>
        <div className="relative m-0 p-0 font-roboto">
          <div className="whitespace-pre-wrap m-0 p-0 font-roboto font-bold text-[15px]">YouTube Downloader</div>
          <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[10px] text-[color:#737373]">v2.1.30</div>
        </div>
      </div>
      <div className="relative m-[0_16px] p-0 font-roboto flex-1 max-w-[640px]">
        <div className="relative m-0 p-0 font-roboto flex items-center gap-2">
          <div className="whitespace-pre-wrap m-0 p-[8px_18px] font-roboto flex-1 [border:1px_solid_rgba(255,255,255,0.07)] text-[color:#fff] rounded-[999px] text-[13px] bg-[rgba(255,255,255,0.04)]">Coller une URL YouTube...</div>
          <button className="whitespace-nowrap m-0 p-[8px_18px] font-roboto rounded-[999px] text-[13px] font-semibold [border:none] text-[color:#fff] shadow-[0_8px_20px_rgba(37,99,235,0.25)] bg-[#2563eb]">Télécharger</button>
          <button className="whitespace-nowrap m-0 p-[7px_10px] font-roboto rounded-[999px] text-[13px] font-semibold [border:1px_solid_rgba(255,255,255,0.12)] text-[color:#e5e5e5] bg-[transparent]">📂</button>
        </div>
      </div>
      <div className="relative m-0 p-0 font-roboto w-[120px]"></div>
    </div>
  );
}
