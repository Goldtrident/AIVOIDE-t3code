import { useCallback, useEffect, useState } from "react";

import { Button } from "../ui/button";
import {
  Dialog,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "../ui/dialog";
import { Input } from "../ui/input";
import { Spinner } from "../ui/spinner";
import { cn } from "../../lib/utils";
import { suggestBranchFrameName, suggestLocalhostFrameName } from "./lib/frameIdentity";
import { normalizeLoopbackFrameUrl } from "./lib/frameUrl";

interface AddFrameDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  branchLabel: string;
  canAddBranchFrame: boolean;
  isFrameNameAvailable: (name: string) => boolean;
  makeFrameNameUnique: (name: string) => string;
  onAddBranchFrame: (input: { path: string; name: string }) => Promise<void>;
  onAddCustomFrame: (input: { url: string; name: string }) => void;
}

type AddFrameMode = "branch" | "custom";

export function AddFrameDialog({
  branchLabel,
  canAddBranchFrame,
  isFrameNameAvailable,
  makeFrameNameUnique,
  open,
  onAddBranchFrame,
  onAddCustomFrame,
  onOpenChange,
}: AddFrameDialogProps) {
  const [mode, setMode] = useState<AddFrameMode>("branch");
  const [pathInput, setPathInput] = useState("/");
  const [urlInput, setUrlInput] = useState("http://localhost:3000");
  const [nameInput, setNameInput] = useState("Homepage");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const suggestBranchName = useCallback(
    (path: string) => makeFrameNameUnique(suggestBranchFrameName(path)),
    [makeFrameNameUnique],
  );
  const suggestLocalhostName = useCallback(
    (url: string) => {
      const normalizedUrl = normalizeLoopbackFrameUrl(url);
      return makeFrameNameUnique(
        normalizedUrl ? suggestLocalhostFrameName(normalizedUrl) : "Localhost",
      );
    },
    [makeFrameNameUnique],
  );

  useEffect(() => {
    if (open) {
      const defaultUrl = "http://localhost:3000";
      setMode(canAddBranchFrame ? "branch" : "custom");
      setPathInput("/");
      setUrlInput(defaultUrl);
      setNameInput(canAddBranchFrame ? suggestBranchName("/") : suggestLocalhostName(defaultUrl));
      setError(null);
      setSubmitting(false);
    }
  }, [canAddBranchFrame, open, suggestBranchName, suggestLocalhostName]);

  const submit = async () => {
    if (submitting) return;
    const trimmedName = nameInput.trim();
    if (!trimmedName) {
      setError("Enter a unique frame name.");
      return;
    }
    if (!isFrameNameAvailable(trimmedName)) {
      setError("A frame with this name already exists.");
      return;
    }
    if (mode === "branch") {
      if (!canAddBranchFrame) {
        setError("This Atelier is not attached to a branch thread.");
        return;
      }
      setSubmitting(true);
      setError(null);
      try {
        await onAddBranchFrame({ path: pathInput, name: trimmedName });
        onOpenChange(false);
      } catch (error) {
        setError(error instanceof Error ? error.message : "Failed to open the branch page.");
      } finally {
        setSubmitting(false);
      }
      return;
    }

    const normalizedUrl = normalizeLoopbackFrameUrl(urlInput);
    if (!normalizedUrl) {
      setError("Enter a localhost URL, such as http://localhost:3000.");
      return;
    }
    onAddCustomFrame({ url: normalizedUrl, name: trimmedName });
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPopup className="max-w-md">
        <DialogHeader>
          <DialogTitle>Add browser frame</DialogTitle>
          <DialogDescription>Open a branch page or another localhost page.</DialogDescription>
        </DialogHeader>
        <DialogPanel className="space-y-4">
          <div className="grid grid-cols-2 rounded-md border border-border bg-muted/30 p-1">
            <button
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition-colors",
                mode === "branch"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              disabled={!canAddBranchFrame || submitting}
              type="button"
              onClick={() => {
                setMode("branch");
                setNameInput(suggestBranchName(pathInput));
                setError(null);
              }}
            >
              Branch page
            </button>
            <button
              className={cn(
                "rounded px-3 py-1.5 text-sm font-medium transition-colors",
                mode === "custom"
                  ? "bg-background text-foreground shadow-sm"
                  : "text-muted-foreground hover:text-foreground",
              )}
              disabled={submitting}
              type="button"
              onClick={() => {
                setMode("custom");
                setNameInput(suggestLocalhostName(urlInput));
                setError(null);
              }}
            >
              Any localhost
            </button>
          </div>

          {mode === "branch" ? (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-foreground">{branchLabel}</span>
              <Input
                autoFocus
                aria-label="Branch page path"
                disabled={submitting || !canAddBranchFrame}
                placeholder="/"
                value={pathInput}
                onChange={(event) => {
                  const nextPath = event.target.value;
                  setPathInput(nextPath);
                  setNameInput(suggestBranchName(nextPath));
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submit();
                  }
                }}
              />
              <Input
                aria-label="Frame name"
                disabled={submitting || !canAddBranchFrame}
                placeholder="Homepage"
                value={nameInput}
                onChange={(event) => {
                  setNameInput(event.target.value);
                  setError(null);
                }}
              />
            </div>
          ) : (
            <div className="grid gap-1.5">
              <span className="text-xs font-medium text-foreground">Localhost URL</span>
              <Input
                autoFocus
                aria-label="Browser frame URL"
                disabled={submitting}
                value={urlInput}
                onChange={(event) => {
                  const nextUrl = event.target.value;
                  setUrlInput(nextUrl);
                  setNameInput(suggestLocalhostName(nextUrl));
                  setError(null);
                }}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    void submit();
                  }
                }}
              />
              <Input
                aria-label="Frame name"
                disabled={submitting}
                placeholder="Localhost 3000"
                value={nameInput}
                onChange={(event) => {
                  setNameInput(event.target.value);
                  setError(null);
                }}
              />
            </div>
          )}
          {error ? <p className="text-destructive-foreground text-xs">{error}</p> : null}
        </DialogPanel>
        <DialogFooter>
          <Button disabled={submitting} variant="outline" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button disabled={submitting} onClick={() => void submit()}>
            {submitting ? <Spinner className="mr-2 size-4" /> : null}
            Add frame
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
