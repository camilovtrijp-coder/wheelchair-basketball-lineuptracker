# Seizoensexport (`lineup-tracker-season`)

Eén knop **Seizoensexport / Season export** bij Historie maakt een JSON-bestand met alle afgeronde
wedstrijden. Dat bestand laad je in een los analysedashboard (een artifact) dat alleen dit bestand
leest en geen toegang heeft tot de app of Firebase.

- Bestandsnaam: `<teamnaam-slug>-seizoen-JJJJMMDD.json`, voor RoBa `roba-seizoen-20261129.json`.
  De datum is de lokale datum van het apparaat; `exportedAt` in het bestand is UTC (ISO 8601).
- Op telefoon deelt de knop het bestand via de Web Share API; waar dat niet kan (laptop) wordt het
  gedownload. Annuleer je het deelvenster, dan gebeurt er niets.
- Het bestand is altijd Nederlands van inhoud (waarschuwingsteksten), ongeacht de interfacetaal,
  net als de CSV-export.
- Code: `v2/src/domain/seasonExport/` (pure builder), `v2/src/application/seasonExport/`
  (lezen + afleveren), `v2/src/infrastructure/seasonExport/` (delen/downloaden),
  knop in `v2/src/ui/game/HistoryPanel.tsx`.

## Welke wedstrijden

Dezelfde lijst als Historie (lokaal en cloud samengevoegd), gelezen via dezelfde fail-closed bron als
de JSON-back-up (`readCompletedGamesForExport` in `v2/src/application/game/CompletedGameRepository.ts`:
in cloudmodus `safeListForBackup()`, in lokale modus `safeListStrict()`).

- Alleen afgeronde wedstrijden; correcties zitten al in de segmenten. Een lopende wedstrijd is niet mee.
- Verwijderde wedstrijden (tombstone, `deletedAt`) zijn nooit mee.
- Kan de historie niet (volledig) gelezen worden, of is de cloudhistorie in cloudmodus nog niet
  door de server bevestigd (nog niet geladen, alleen uit de offline cache, of na een cloud-leesfout),
  dan komt er **geen bestand** maar een foutmelding (NL/EN). Lokaal: één onleesbaar item geeft ook een
  foutmelding in plaats van een kortere lijst. Bij 0 wedstrijden is de knop uitgeschakeld. Er wordt dus
  nooit een bestand met een lege of onvolledige lijst gemaakt.
- Wijkt het aantal wedstrijden in het bestand af van wat Historie op dat moment toont, dan staat er een
  `game-count-mismatch`-waarschuwing in het bestand.

## Structuur (schemaVersion 1)

```json
{
  "type": "lineup-tracker-season",
  "schemaVersion": 1,
  "exportedAt": "2026-11-29T09:00:00.000Z",
  "teamName": "RoBa",
  "settings": {
    "quarterCount": 4,
    "useClassLimit": true,
    "classBaseLimit": 14.5,
    "maxBonus": 2.5
  },
  "players": [
    {
      "id": "1",
      "nr": "4",
      "name": "…",
      "class": 2.5,
      "tag1": true,
      "tag2": false
    }
  ],
  "games": [
    {
      "id": "…",
      "date": "ISO-datum",
      "opponent": "…",
      "competition": "…",
      "corrected": true,
      "quarterCount": 4,
      "useClassLimit": true,
      "result": "W",
      "totals": {
        "durationSec": 2400,
        "pointsFor": 68,
        "pointsAgainst": 45,
        "turnovers": 9
      },
      "segments": [
        {
          "quarter": 1,
          "index": 0,
          "beginSec": 0,
          "endSec": 300,
          "durationSec": 300,
          "playerIds": ["1", "2", "3", "4", "5"],
          "pointsFor": 9,
          "pointsAgainst": 6,
          "turnovers": 1,
          "classTotal": 12.5,
          "classLimit": 14.5
        }
      ],
      "warnings": [
        {
          "code": "quarter-without-segments",
          "quarter": 3,
          "text": "Kwart 3 heeft geen segment"
        }
      ]
    }
  ],
  "warnings": []
}
```

### Velden

| Veld                                     | Betekenis                                                                                                                                                   |
| ---------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `teamName`                               | Teamnaam uit de instellingen.                                                                                                                               |
| `settings`                               | `quarterCount`, `useClassLimit`, `classBaseLimit`, `maxBonus` uit de instellingen op het moment van export.                                                 |
| `players[].id`                           | `GamePlayer.rosterId` als tekst. Stabiel over wedstrijden heen, ook als het rugnummer wijzigt.                                                              |
| `players[].nr/name/class`                | Zoals bij de **laatste** wedstrijd waarin de speler in een segment stond. `class` is een getal, of `null` als de opgeslagen klasse geen getal is.           |
| `players[].tag1/tag2`                    | Categorie 1 = `vrouw`-vlag, categorie 2 = `jeugd`-vlag van de speler (de labels zijn instelbaar in de app).                                                 |
| `games[].corrected`                      | `true` als het correctielogboek van de wedstrijd minstens één item heeft. De segmenten bevatten de correcties al; het logboek zelf wordt niet geëxporteerd. |
| `games[].result`                         | `W`, `L` of `D` op basis van de uitslag.                                                                                                                    |
| `games[].useClassLimit` / `quarterCount` | Zoals bevroren bij het afronden van die wedstrijd.                                                                                                          |
| `totals.pointsFor/pointsAgainst`         | De uitslag zoals Historie die toont (`scoreFor`/`scoreAgainst`).                                                                                            |
| `totals.durationSec` / `turnovers`       | Uit dezelfde functies als Stats en Trends (`totalSegmentSeconds`, `sumTurnovers`).                                                                          |
| `segments[].index`                       | Volgorde binnen de wedstrijd (0-gebaseerd): kwart, dan begintijd.                                                                                           |
| `segments[].beginSec/endSec`             | **Verstreken** seconden sinds de start van het kwart (zie hieronder).                                                                                       |
| `segments[].playerIds`                   | De `players[].id`'s van de opgeslagen opstelling (normaal 5); niet aangevuld of ingekort.                                                                   |
| `segments[].turnovers`                   | Eigen turnovers in het segment. Ontbreekt de waarde in de bron (oude data), dan 0 en geeft `missing-turnovers` een waarschuwing.                            |
| `segments[].classTotal` / `classLimit`   | `Segment.classSum` en `Segment.allowed` (incl. bonussen) zoals opgeslagen. Alleen betekenisvol als `game.useClassLimit` `true` is.                          |
| `games[].warnings`                       | Meldingen uit "Data quality" (Trends) voor deze wedstrijd, plus zelfcontroles (zie hieronder).                                                              |
| `warnings`                               | Meldingen over het bestand als geheel; leeg als alles klopt.                                                                                                |

### Klok: `beginSec` en `endSec`

De app slaat de klok van een segment op zoals die is ingevoerd. Bij een **aftellende klok**
(instelling `clockDown`) loopt die van 600 naar 0 (`beginSec > endSec`), bij een oplopende klok van 0
naar 600. Een afgerond segment onthoudt de richting niet. De export leidt die per wedstrijd af: komt
in een segment `beginSec > endSec` voor, dan telt de wedstrijd af en wordt elke tijd omgerekend naar
`600 − waarde`. Een wedstrijd met alleen segmenten van 0 seconden wordt als oplopend behandeld.
Het gevolg is dat `beginSec`/`endSec` altijd verstreken seconden binnen het kwart zijn (een kwart is
10 minuten = 600 s).

### Waarschuwingen

Elke waarschuwing heeft een stabiele `code` (voor het dashboard) en een Nederlandse `text`.

| Code                                                  | Bron                                                                                          |
| ----------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `quarter-without-segments` (`quarter`)                | Data quality: kwart zonder segment.                                                           |
| `playtime-below-total` (`seconds`, `expectedSeconds`) | Data quality: speeltijd onder `quarterCount × 10 min`.                                        |
| `zero-length-segments` (`count`)                      | Data quality: segmenten van 0 seconden.                                                       |
| `missing-turnovers`                                   | Data quality: geen enkel segment heeft turnovers vastgelegd (oude data).                      |
| `partial-segments-excluded` (`count`)                 | Segment met een onbekende spelersreferentie; dit segment is **niet** geëxporteerd.            |
| `segments-total-mismatch`                             | Zelfcontrole: de geëxporteerde segmenten tellen niet op tot `totals.durationSec`/`turnovers`. |
| `segments-score-mismatch`                             | Zelfcontrole: de geëxporteerde segmenten tellen niet op tot de uitslag.                       |
| `game-count-mismatch` (bestandsniveau)                | Zelfcontrole: aantal wedstrijden in de export wijkt af van Historie.                          |

De zelfcontroles corrigeren niets; ze melden alleen. Een verschil kan bijvoorbeeld ontstaan als er punten
zijn gescoord terwijl er geen segment openstond.

## Privacy

Het bestand bevat **geen** e-mailadressen, gebruikers-id's (ook niet `correctedBy` of `deletedBy`),
organisatie- of team-id's, ledenlijst, uitnodigingen, logo of kleuren. Wel staan er spelersnamen,
rugnummers, klassen en tegenstandernamen in; deel het bestand dus alleen met mensen die dat mogen zien.
Er gaat niets naar een server: het bestand wordt in de browser gebouwd.

## Versiebeleid

`schemaVersion` staat in `v2/src/domain/seasonExport/types.ts`
(`SEASON_EXPORT_SCHEMA_VERSION`). Verhoog het bij **elke wijziging die niet achterwaarts compatibel is**:
een veld verwijderen of hernoemen, of de betekenis of eenheid ervan wijzigen. Een extra, optioneel veld
is wel compatibel en vraagt geen nieuwe versie. Een lezer moet een hogere `schemaVersion` dan hij kent
weigeren in plaats van gokken.

## Bekende beperkingen

- `players` bevat alleen spelers die in een geëxporteerd segment stonden, niet de hele teamlijst.
- `class` en `tag1`/`tag2` zijn de waarden van de laatste wedstrijd waarin de speler speelde; een
  eerdere klassewijziging per wedstrijd zit er niet in.
- `classTotal`/`classLimit` zijn niet bruikbaar in wedstrijden zonder klassegrens (`useClassLimit: false`).
- De klokrichting wordt afgeleid (zie boven); een wedstrijd waarin geen enkel segment een positieve
  duur heeft kan niet onderscheiden worden.
- Cloudmodus: zonder verbinding (cloudlijst alleen uit de cache) kan er geen seizoensexport worden
  gemaakt; maak verbinding en probeer het opnieuw.
- Dit formaat is nieuw en staat los van de JSON-back-up (`lineup-tracker-backup`); het bestand is niet
  bedoeld om terug te importeren.
