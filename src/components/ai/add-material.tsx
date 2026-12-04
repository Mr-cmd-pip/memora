"use client";

import { useState } from "react";
import { ClipboardPaste, FileUp } from "lucide-react";
import { SegmentedControl } from "@/components/ui/segmented";
import { DocumentUpload } from "./document-upload";
import { PasteText } from "./paste-text";

/** Add study material: upload a file or paste text. */
export function AddMaterial() {
  const [tab, setTab] = useState<"upload" | "paste">("upload");
  return (
    <div className="space-y-3">
      <SegmentedControl
        name="add-material"
        legend="How to add material"
        value={tab}
        onChange={setTab}
        options={[
          { value: "upload", label: "Upload a file", icon: <FileUp /> },
          { value: "paste", label: "Paste text", icon: <ClipboardPaste /> },
        ]}
      />
      {tab === "upload" ? <DocumentUpload /> : <PasteText />}
    </div>
  );
}
