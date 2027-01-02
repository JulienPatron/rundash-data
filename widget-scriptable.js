// Widget iOS — Scriptable (ADR-039)
//
// INSTALLATION
//   1. App Store → installer « Scriptable » (gratuit).
//   2. Scriptable → « + » → coller tout ce fichier → nommer « RunDash ».
//   3. Écran d'accueil → appui long → « + » → Scriptable → choisir la taille.
//   4. Appui long sur le widget → « Modifier le widget » :
//        Script    : RunDash
//        Parameter : l'URL de status.json
//                    (ex. https://mon-site.netlify.app/status.json)
//
// L'URL passe par le paramètre du widget, PAS en dur dans le script : on
// peut ainsi changer d'hébergeur sans rééditer le code, et poser deux
// widgets sur des sources différentes.
//
// HORS LIGNE — le widget garde la dernière réponse réussie et affiche
// TOUJOURS l'âge réel de la donnée. C'est la même règle que `sync_state`
// côté Python : un widget qui afficherait la séance d'avant-hier sans le
// dire serait exactement le « cache muet » que ce projet s'interdit.
//
// Aucun calcul ici : les libellés de statut (« Équilibré », « en baisse »)
// arrivent déjà classés par `metrics/status.py`. Le widget met en forme,
// il ne juge pas.

const URL_DEFAUT = "";
const FICHIER_CACHE = "coach-status.json";

const COULEURS = {
  accent: new Color("#8D41A3"),
  good: new Color("#2f8f5b"),
  warn: new Color("#a5720a"),
  bad: new Color("#c1382b"),
  neutral: new Color("#59636c"),
  muted: new Color("#8b959d"),
};

// ---------------------------------------------------------------- données

function fichierCache() {
  const fm = FileManager.local();
  return fm.joinPath(fm.cacheDirectory(), FICHIER_CACHE);
}

function lireCache() {
  const fm = FileManager.local();
  const chemin = fichierCache();
  if (!fm.fileExists(chemin)) return null;
  try {
    return JSON.parse(fm.readString(chemin));
  } catch (e) {
    return null;
  }
}

function ecrireCache(data) {
  try {
    FileManager.local().writeString(fichierCache(), JSON.stringify(data));
  } catch (e) {
    // Un cache non écrit n'est pas une raison de ne rien afficher.
  }
}

async function chargerStatus(url) {
  if (!url) return { data: lireCache(), horsLigne: true, sansUrl: true };
  try {
    const requete = new Request(url);
    requete.timeoutInterval = 15;
    const data = await requete.loadJSON();
    ecrireCache(data);
    return { data, horsLigne: false };
  } catch (e) {
    return { data: lireCache(), horsLigne: true };
  }
}

// ---------------------------------------------------------------- format

function ageTexte(iso) {
  if (!iso) return "jamais synchronisé";
  // `generated_at` est une heure locale sans fuseau (datetime.isoformat) ;
  // remplacer l'espace éventuel rend la chaîne lisible par Date().
  const t = new Date(iso.replace(" ", "T"));
  if (isNaN(t.getTime())) return "date illisible";
  const minutes = Math.floor((Date.now() - t.getTime()) / 60000);
  if (minutes < 2) return "à l'instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const heures = Math.floor(minutes / 60);
  if (heures < 24) return `il y a ${heures} h`;
  const jours = Math.floor(heures / 24);
  return `il y a ${jours} j`;
}

function couleurSeverite(severite) {
  return COULEURS[severite] || COULEURS.neutral;
}

// ---------------------------------------------------------------- rendu

function ligne(widget, texte, { taille = 13, couleur = null, gras = false } = {}) {
  const t = widget.addText(texte);
  t.font = gras ? Font.semiboldSystemFont(taille) : Font.systemFont(taille);
  if (couleur) t.textColor = couleur;
  return t;
}

function construireWidget(data, horsLigne, sansUrl) {
  const widget = new ListWidget();
  widget.setPadding(14, 14, 14, 14);

  if (sansUrl && !data) {
    ligne(widget, "RunDash", { taille: 15, gras: true, couleur: COULEURS.accent });
    widget.addSpacer(4);
    ligne(widget, "Renseigner l'URL de status.json dans le paramètre du widget.", {
      taille: 11,
      couleur: COULEURS.muted,
    });
    return widget;
  }

  if (!data) {
    ligne(widget, "RunDash", { taille: 15, gras: true, couleur: COULEURS.accent });
    widget.addSpacer(4);
    ligne(widget, "Aucune donnée disponible.", { taille: 12, couleur: COULEURS.bad });
    return widget;
  }

  const taille = config.widgetFamily || "medium";
  const seance = data.session_today;
  const charge = (data.status || {}).load;
  const ef = (data.status || {}).ef;

  // --- titre : la séance du jour, ou son absence
  let titre;
  if (!data.program_started) {
    titre = "Programme à venir";
  } else if (seance) {
    titre = seance.summary;
  } else {
    titre = "Repos";
  }
  ligne(widget, titre, { taille: taille === "small" ? 17 : 20, gras: true });

  if (data.program_started && seance && seance.hr_zone) {
    ligne(widget, `FC Z${seance.hr_zone}`, { taille: 11, couleur: COULEURS.muted });
  } else if (!data.program_started) {
    ligne(widget, `début le ${data.program_start_date}`, {
      taille: 11,
      couleur: COULEURS.muted,
    });
  }

  widget.addSpacer(8);

  // --- statuts, mot pour mot ceux du dashboard
  if (charge && charge.tsb_label) {
    ligne(widget, `Charge · ${charge.tsb_label}`, {
      taille: 12,
      gras: true,
      couleur: couleurSeverite(charge.tsb_severity),
    });
  }
  if (ef && ef.trend) {
    ligne(widget, `EF · ${ef.trend}`, { taille: 12, couleur: COULEURS.neutral });
  }

  // --- grand format : la semaine
  if (taille === "large" && data.week && data.week.sessions.length) {
    widget.addSpacer(8);
    const cible = data.week.target_km
      ? ` — ${String(data.week.target_km.toFixed(1)).replace(".", ",")} km`
      : "";
    ligne(widget, `Semaine du ${data.week.label}${cible}`, {
      taille: 11,
      gras: true,
      couleur: COULEURS.muted,
    });
    widget.addSpacer(2);
    for (const s of data.week.sessions) {
      const faite = s.status === "completed";
      ligne(widget, `${faite ? "✓" : "·"} ${s.summary}`, {
        taille: 11,
        couleur: faite ? COULEURS.good : COULEURS.neutral,
      });
    }
  }

  widget.addSpacer();

  // --- pied : l'âge réel, toujours. Jamais de cache muet.
  const sources = (data.freshness || {}).sources_failing || [];
  let pied = ageTexte(data.generated_at);
  if (horsLigne) pied = `hors ligne · ${pied}`;
  if (sources.length) pied += ` · échec sync`;
  ligne(widget, pied, {
    taille: 10,
    couleur: horsLigne || sources.length ? COULEURS.warn : COULEURS.muted,
  });

  return widget;
}

// ---------------------------------------------------------------- main

const url = (args.widgetParameter || URL_DEFAUT || "").trim();
const { data, horsLigne, sansUrl } = await chargerStatus(url);
const widget = construireWidget(data, horsLigne, sansUrl);

if (config.runsInWidget) {
  Script.setWidget(widget);
} else {
  await widget.presentMedium();
}
Script.complete();
