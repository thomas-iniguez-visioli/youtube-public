# Refonte UI — export Kite (react-tailwind)

Maquettes réalisées avec le serveur MCP Kite (kite.new), exportées en JSX/Tailwind.

## Fichiers Kite (source de vérité, éditables)

- Fichier 1 : https://kite.new/p/8pafkfiyc4nyib8c — pages **Bibliothèque**, **Lecture**, **Suggestions**
- Fichier 2 : https://kite.new/p/cu3qbrhhvikcxs2y — pages **Chaînes suivies**, **Patchnotes**

## Contenu exporté

```
design-export/
├── components/
│   ├── AppNav.jsx        # barre de navigation (marque + recherche URL + actions)
│   ├── VideoCard.jsx     # carte vidéo (vignette, durée, 📦 zip, titre, meta)
│   ├── ChannelCard.jsx  # carte chaîne suivie (Bibliothèque)
│   └── ChannelRow.jsx   # ligne chaîne suivie (page Suivis)
└── screens/
    ├── Bibliotheque.jsx
    ├── Lecture.jsx
    ├── Suggestions.jsx
    ├── ChainesSuivies.jsx
    └── Patchnotes.jsx
```

## Remarques

- Export `layer_export format="react-tailwind"` : classes Tailwind arbitbares (`[... ]`) pour les valeurs non standard — à nettoyer si besoin.
- Les composants Kite (`AppNav`, `VideoCard`, `ChannelCard`, `ChannelRow`) ont des propriétés texte (data-name) ; dans le code exporté, passe leurs valeurs en props React.
- Thème sombre fidèle à l'app : fond `#050505`, accent bleu `#2563eb`, rouge YouTube `#dc2626`, police Roboto (`@theme --font-roboto`, voir le commentaire en tête de chaque fichier).
