"use client";

import { Header } from "@/components/layout/Header";
import { StudyLibraryView } from "@/components/bd/StudyLibraryView";

export default function TeacherMaterialsPage() {
  return (
    <div className="flex flex-col min-h-screen">
      <Header title="Lecture Sheets & Study Materials" />
      <main className="mx-auto w-full max-w-[1600px] flex-1 p-4 sm:p-6 animate-in-page">
        <StudyLibraryView canUpload={true} showPhysicalCatalog={false} />
      </main>
    </div>
  );
}
