import { useEffect } from "react";
import { createPortal } from "react-dom";
import { GamePage, type CustomGameSession } from "../features/game/GamePage";

interface Props {
  session: CustomGameSession;
  onClose: () => void;
}

/**
 * Opens the full Dojo GamePage inside a wide modal portaled to document.body,
 * populated exclusively with the data currently being studied in Kanji, Vocabulary,
 * Grammar, Sentences, or Alphabet.
 */
export function StudyGameModal({ session, onClose }: Props) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !document.querySelector(".celebration-backdrop")) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return createPortal(
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal-sheet modal-sheet--game" onClick={(e) => e.stopPropagation()}>
        <GamePage customSession={session} onCloseModal={onClose} />
      </div>
    </div>,
    document.body
  );
}
