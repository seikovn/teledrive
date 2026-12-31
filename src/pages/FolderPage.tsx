import { useState } from "react";
import { useParams } from "react-router-dom";
import { FileBrowser } from "@/components/files/FileBrowser";
import { normalizeFolderPath } from "@/lib/utils";
import { useFileStore } from "@/stores/fileStore";
import { getFolderFullPath, isFolderEntry } from "@/lib/files/folderOperations";
import { isUnlocked, cacheUnlock } from "@/lib/secure/tdlock";
import { verifyCanary } from "@/lib/secure/lockService";
import { LockDialog } from "@/components/files/LockDialog";
import { Button } from "@/components/ui/button";

export default function FolderPage() {
  const { "*": path } = useParams();
  const folderPath = path ? normalizeFolderPath(path) : "/";
  const files = useFileStore((s) => s.files);
  const [, force] = useState(0);
  const folder = files.find((f) => isFolderEntry(f) && getFolderFullPath(f) === folderPath);
  const locked = folder?.lock?.kind === "folder" && !isUnlocked(folder.id);
  if (locked && folder) {
    return (
      <div className="flex flex-col items-center gap-3 p-10 text-center">
        <p className="text-4xl">🔒</p>
        <p className="font-medium">This folder is encrypted</p>
        <LockDialog file={folder} mode="open-folder" open onClose={() => history.back()}
          onSubmit={async (pw) => {
            if (!folder.lock?.canaryB64 || !(await verifyCanary(folder.lock.canaryB64, pw)))
              throw new Error("Wrong password");
            cacheUnlock(folder.id, pw); force((n) => n + 1);
          }} />
        <Button variant="outline" onClick={() => history.back()}>Back</Button>
      </div>
    );
  }
  return <FileBrowser folderPath={folderPath} mode="drive" />;
}
