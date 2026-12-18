/* Add to your CSS:
@theme {
  --font-roboto: 'Roboto', sans-serif;
}
*/
import type { CSSProperties } from "react";

export type AppNavProps = {
  style?: CSSProperties;
};

export function AppNav({ style }: AppNavProps) {
  return (
    <div className="relative m-0 p-[12px_24px] font-roboto [border-bottom:1px_solid_rgba(255,255,255,0.06)] flex items-center justify-between gap-4 bg-[rgba(5,5,5,0.85)]" style={{ ...style }}>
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
          <button className="whitespace-nowrap m-0 p-[8px_18px] font-roboto rounded-[999px] text-[13px] font-semibold [border:none] text-[color:#fff] bg-[#2563eb]">Télécharger</button>
          <button className="whitespace-nowrap m-0 p-[7px_10px] font-roboto rounded-[999px] text-[13px] font-semibold [border:1px_solid_rgba(255,255,255,0.12)] text-[color:#e5e5e5] bg-[transparent]">📂</button>
        </div>
      </div>
      <div className="relative m-0 p-0 font-roboto w-[120px]"></div>
    </div>
  );
}

export function Frame() {
  return (
    <div className="relative m-0 p-0 font-roboto w-[1280px] h-[800px] text-[color:#f5f5f5] flex flex-col bg-[#050505]">
      <AppNav style={{ padding: "0" }} />
      <div className="relative m-0 p-6 font-roboto flex-1 overflow-hidden">
        <div className="relative m-0 p-0 font-roboto flex items-center justify-between mb-4">
          <div className="whitespace-pre-wrap m-0 p-0 font-roboto text-[20px] font-bold text-[color:#fff]">📜 Notes de version</div>
        </div>
        <div className="relative m-0 p-0 font-roboto mb-[22px]">
          <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5 text-[16px] font-bold text-[color:#60a5fa] mb-2">
            <div className="whitespace-pre-wrap">v2.1.30</div>
            <span className="whitespace-pre-wrap m-0 p-[2px_10px] font-roboto [border:1px_solid_rgba(37,99,235,0.4)] text-[color:#93c5fd] text-[11px] rounded-[999px] bg-[rgba(37,99,235,0.15)]">actuelle</span>
            <span className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373] font-normal">16 nov. 2026</span>
          </div>
          <h3 className="whitespace-pre-wrap text-[13px] font-semibold m-[10px_0_4px] p-0 font-roboto text-[color:#a3a3a3]">Améliorations</h3>
          <ul className="whitespace-pre-wrap m-0 p-0 font-roboto ml-[18px] list-disc"><li className="ml-[1.25em]">Journalisation de l'empreinte mémoire (RSS/heap) dans les rapports Rollbar</li><li className="ml-[1.25em]">Signature des mises à jour via SignPath avec repli sur certificat auto-signé</li></ul>
          <h3 className="whitespace-pre-wrap text-[13px] font-semibold m-[10px_0_4px] p-0 font-roboto text-[color:#a3a3a3]">Corrections</h3>
          <ul className="whitespace-pre-wrap m-0 p-0 font-roboto ml-[18px] list-disc"><li className="ml-[1.25em]">Renommage fiable du fichier temporaire après téléchargement</li></ul>
        </div>
        <div className="relative m-0 p-0 font-roboto mb-[22px]">
          <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5 text-[16px] font-bold text-[color:#60a5fa] mb-2">
            <div className="whitespace-pre-wrap">v2.1.29</div>
            <span className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373] font-normal">30 oct. 2026</span>
          </div>
          <h3 className="whitespace-pre-wrap text-[13px] font-semibold m-[10px_0_4px] p-0 font-roboto text-[color:#a3a3a3]">Améliorations</h3>
          <ul className="whitespace-pre-wrap m-0 p-0 font-roboto ml-[18px] list-disc"><li className="ml-[1.25em]">Expérimentation A/B LaunchDarkly sur les vues vidéo et les clics de conversion</li><li className="ml-[1.25em]">Indexation des vignettes par chaîne pour un chargement plus rapide</li></ul>
        </div>
        <div className="relative m-0 p-0 font-roboto mb-[22px]">
          <div className="relative m-0 p-0 font-roboto flex items-center gap-2.5 text-[16px] font-bold text-[color:#60a5fa] mb-2">
            <div className="whitespace-pre-wrap">v2.1.28</div>
            <span className="whitespace-pre-wrap m-0 p-0 font-roboto text-[11px] text-[color:#737373] font-normal">27 oct. 2026</span>
          </div>
          <h3 className="whitespace-pre-wrap text-[13px] font-semibold m-[10px_0_4px] p-0 font-roboto text-[color:#a3a3a3]">Corrections</h3>
          <ul className="whitespace-pre-wrap m-0 p-0 font-roboto ml-[18px] list-disc"><li className="ml-[1.25em]">Compatibilité des routes sous Express 5 (path-to-regexp)</li><li className="ml-[1.25em]">Gestion des URLs de mise à jour inexistantes sans fuite de fichier temporaire</li></ul>
        </div>
      </div>
    </div>
  );
}

