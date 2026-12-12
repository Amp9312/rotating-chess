# Character portraits

Drop finalized character portraits here (e.g. asprite exports
named after the character in `src/game/characters.ts`).

    public/portraits/neo.svg
    public/portraits/joey.svg

The filenames are the stable contract: each entry in
`BOT_CHARACTERS` has a `portraitUrl` pointing at its file. If
you ship different filenames/formats, replace the files and
update the matching `portraitUrl` — one field per character,
no other code changes.

Until real art exists, these placeholder SVGs ship with the
app (gold "N" for Neo, green "J" for Joey).