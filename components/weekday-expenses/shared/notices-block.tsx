'use client';

import { ChevronDown, Info } from 'lucide-react';
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '@/components/ui/collapsible';
import { Button } from '@/components/ui/button';

export function NoticesBlock({ notices }: { notices: string[] }) {
  if (notices.length === 0) return null;

  if (notices.length === 1) {
    return (
      <p className="flex items-start gap-2 rounded-md border p-3 text-sm">
        <Info aria-hidden="true" className="mt-0.5 h-4 w-4 shrink-0" />
        {notices[0]}
      </p>
    );
  }

  return (
    <Collapsible className="rounded-md border p-1 text-sm">
      <CollapsibleTrigger asChild>
        <Button
          variant="ghost"
          size="sm"
          className="group w-full justify-start hover:bg-muted hover:text-foreground"
        >
          <Info aria-hidden="true" />
          {notices.length} avisos
          <ChevronDown
            aria-hidden="true"
            className="ml-auto group-data-[state=open]:rotate-180"
          />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <ul className="space-y-1 px-3 py-2">
          {notices.map((notice) => (
            <li key={notice}>{notice}</li>
          ))}
        </ul>
      </CollapsibleContent>
    </Collapsible>
  );
}
