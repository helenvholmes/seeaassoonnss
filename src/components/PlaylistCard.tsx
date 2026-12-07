import type { PlaylistItem } from "@/lib/schema";

/**
 * Spotify's own player for a playlist or song, shown straight away (nothing plays until the reader presses play).
 * Spotify colors it from the cover art, or dark with theme=0; it takes no other color. In the editor the player
 * ignores the pointer, so the item can be selected and dragged.
 */
export function PlaylistCard({ item, interactive }: { item: PlaylistItem; interactive: boolean }) {
  const { spotifyId, title, caption } = item.content;
  const kind = item.content.kind ?? "playlist";
  const noun = kind === "track" ? "song" : "playlist";
  const theme = item.content.theme === "dark" ? "?theme=0" : "";

  return (
    <div className="playlist-player">
      <iframe
        className="playlist-embed"
        title={`Spotify ${noun}: ${title}`}
        src={`https://open.spotify.com/embed/${kind}/${spotifyId}${theme}`}
        allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
        loading="lazy"
        tabIndex={interactive ? undefined : -1}
        style={interactive ? undefined : { pointerEvents: "none" }}
      />
      {caption ? <p className="playlist-player-caption">{caption}</p> : null}
    </div>
  );
}
