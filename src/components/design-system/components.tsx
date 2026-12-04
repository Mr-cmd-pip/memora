"use client";

import { useState } from "react";
import { Copy, Inbox, LogOut, MoreHorizontal, Pencil, Plus, Settings, Share2, Trash2 } from "lucide-react";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Badge, Card, EmptyState, ErrorState, MetaList, Skeleton, SuccessState } from "@/components/ui/card";
import { ConfirmDialog } from "@/components/ui/confirm-button";
import { Dialog, useDialog } from "@/components/ui/dialog";
import { Field, FormError, Input, Textarea } from "@/components/ui/field";
import { Kbd } from "@/components/ui/kbd";
import { Menu, MenuItem, MenuLabel, MenuSeparator } from "@/components/ui/menu";
import { SegmentedControl, SegmentedNav } from "@/components/ui/segmented";
import { Spinner } from "@/components/ui/spinner";
import { useToast } from "@/components/ui/toast";
import { Tooltip } from "@/components/ui/tooltip";
import { Section } from "./foundations";

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="grid gap-3 border-t border-line py-4 first:border-t-0 sm:grid-cols-[9rem_1fr] sm:items-center">
      <span className="text-sm text-muted">{label}</span>
      <div className="flex flex-wrap items-center gap-3">{children}</div>
    </div>
  );
}

export function ComponentGallery() {
  const toast = useToast();
  const dialog = useDialog();
  const confirm = useDialog();
  const [view, setView] = useState<"cards" | "list">("cards");

  return (
    <>
      <Section id="buttons" title="Buttons" intro="One primary action per screen. Secondary for the rest; ghost inside toolbars and lists; danger only to confirm a destructive step.">
        <Card className="px-5">
          <Row label="Variants">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
            <Button variant="danger-ghost">Remove</Button>
          </Row>
          <Row label="Sizes">
            <Button size="sm">Small</Button>
            <Button>Medium</Button>
            <Button size="lg">Large</Button>
            <Tooltip content="New deck">
              <Button size="icon" variant="secondary" aria-label="New deck"><Plus className="h-4 w-4" aria-hidden /></Button>
            </Tooltip>
          </Row>
          <Row label="States">
            <Button loading>Saving</Button>
            <Button disabled>Disabled</Button>
            <Button variant="secondary"><Pencil className="h-4 w-4" aria-hidden /> With icon</Button>
          </Row>
        </Card>
      </Section>

      <Section id="inputs" title="Inputs" intro="Labels above fields, always visible. Hints below; an error replaces the hint. Fields are 16px on phones so iOS doesn't zoom.">
        <Card className="grid gap-5 p-6 md:grid-cols-2">
          <Field label="Deck title" htmlFor="ds-title" hint="Shown on Explore if you publish it.">
            <Input id="ds-title" placeholder="Cell biology" />
          </Field>
          <Field label="Subject" htmlFor="ds-subject" error="Choose a subject">
            <Input id="ds-subject" aria-invalid aria-describedby="ds-subject-error" />
          </Field>
          <Field label="Description" htmlFor="ds-desc" className="md:col-span-2">
            <Textarea id="ds-desc" rows={3} />
          </Field>
          <div className="md:col-span-2">
            <FormError message="We couldn't save the deck. Check your connection and try again." />
          </div>
          <div className="flex flex-wrap items-center gap-4 md:col-span-2">
            <SegmentedControl
              name="ds-view"
              legend="View"
              value={view}
              onChange={setView}
              options={[{ value: "cards", label: "Cards" }, { value: "list", label: "List" }]}
            />
            <span className="text-sm text-muted">Segmented control (a choice)</span>
          </div>
        </Card>
      </Section>

      <Section id="containers" title="Cards and containers" intro="One border, one radius, almost no shadow. Don't nest cards; use a divider or a sunken well inside one instead.">
        <div className="grid gap-4 md:grid-cols-3">
          <Card className="p-5">
            <div className="flex gap-2"><Badge>Biology</Badge><Badge tone="accent">AI</Badge></div>
            <h3 className="mt-3 font-semibold">Cell biology</h3>
            <MetaList className="mt-2" items={["42 cards", "Studied 2h ago"]} />
          </Card>
          <Card className="p-5">
            <h3 className="font-semibold">Badges</h3>
            <div className="mt-3 flex flex-wrap gap-2">
              <Badge>Neutral</Badge><Badge tone="accent">Accent</Badge><Badge tone="success">Learned</Badge><Badge tone="warning">Due</Badge>
            </div>
          </Card>
          <div className="rounded-xl bg-sunken p-5">
            <h3 className="font-semibold">Sunken well</h3>
            <p className="mt-1 text-sm text-muted">For grouped secondary content inside a page.</p>
          </div>
        </div>
      </Section>

      <Section id="overlays" title="Modals, menus and tooltips" intro="Native <dialog> and popover: the browser handles focus, Escape and the top layer. Menus hold secondary actions; tooltips name icon-only controls.">
        <Card className="px-5">
          <Row label="Dialog">
            <Button variant="secondary" onClick={dialog.open}>Open dialog</Button>
            <Button variant="secondary" onClick={confirm.open}>Confirm delete</Button>
          </Row>
          <Row label="Menu">
            <Menu label="Options">
              <MenuLabel>Deck</MenuLabel>
              <MenuItem icon={<Pencil />} onSelect={() => toast.info("Edit")} hint="E">Edit</MenuItem>
              <MenuItem icon={<Copy />} onSelect={() => toast.success("Duplicated")}>Duplicate</MenuItem>
              <MenuItem icon={<Share2 />} onSelect={() => toast.success("Link copied")}>Share</MenuItem>
              <MenuSeparator />
              <MenuItem icon={<Trash2 />} tone="danger" onSelect={confirm.open}>Delete</MenuItem>
            </Menu>
            <Menu label="More actions" icon={<MoreHorizontal />} align="end">
              <MenuItem icon={<Settings />} onSelect={() => toast.info("Settings")}>Settings</MenuItem>
              <MenuItem icon={<LogOut />} onSelect={() => toast.info("Logged out")}>Log out</MenuItem>
            </Menu>
          </Row>
          <Row label="Tooltip">
            <Tooltip content="Copy link">
              <Button size="icon" variant="ghost" aria-label="Copy link"><Copy className="h-4 w-4" aria-hidden /></Button>
            </Tooltip>
            <span className="text-sm text-muted">Hover or Tab to it. Press <Kbd>Esc</Kbd> to dismiss.</span>
          </Row>
        </Card>
        <Dialog
          control={dialog}
          title="Rename deck"
          description="The new name shows everywhere, including Explore."
          footer={<><Button variant="secondary" onClick={dialog.close}>Cancel</Button><Button onClick={dialog.close}>Save</Button></>}
        >
          <Field label="Title" htmlFor="ds-rename"><Input id="ds-rename" defaultValue="Cell biology" autoFocus /></Field>
        </Dialog>
        <ConfirmDialog control={confirm} title="Delete “Cell biology”?" description="This deletes the deck and its 42 cards. This can't be undone." onConfirm={confirm.close} />
      </Section>

      <Section id="feedback" title="Notifications and alerts" intro="Toasts confirm what just happened and disappear. Alerts stay on the page while their condition holds.">
        <Card className="px-5">
          <Row label="Toasts">
            <Button variant="secondary" size="sm" onClick={() => toast.success("Deck saved")}>Success</Button>
            <Button variant="secondary" size="sm" onClick={() => toast.info("12 cards are due tomorrow")}>Info</Button>
            <Button variant="secondary" size="sm" onClick={() => toast.warning("You're offline. Changes will sync later.")}>Warning</Button>
            <Button variant="secondary" size="sm" onClick={() => toast.error("Couldn't delete the deck")}>Error</Button>
          </Row>
        </Card>
        <div className="grid gap-3">
          <Alert tone="info" title="Tip">Generate cards from a PDF in AI Studio.</Alert>
          <Alert tone="success">Your email address is confirmed.</Alert>
          <Alert tone="warning" action={<Button size="sm" variant="secondary">Send link again</Button>}>Confirm your email address to publish notes and decks.</Alert>
          <Alert tone="danger" title="Upload failed">The file is larger than 4 MB.</Alert>
        </div>
      </Section>

      <Section id="states" title="Loading, empty, error and success states" intro="Skeletons take the shape of what's loading. Empty states say what goes here and give the one action that adds it.">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card className="space-y-3 p-5" aria-hidden>
            <Skeleton className="h-6 w-1/2" />
            <Skeleton className="h-4 w-3/4" />
            <div className="grid grid-cols-3 gap-3 pt-2">
              <Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" /><Skeleton className="h-20 rounded-xl" />
            </div>
            <p className="flex items-center gap-2 pt-1 text-sm text-muted"><Spinner className="h-4 w-4" /> Spinner, for actions in progress</p>
          </Card>
          <EmptyState icon={<Inbox />} title="No decks yet" description="Make a deck by hand, or generate one from your notes." action={<Button size="sm">New deck</Button>} />
          <ErrorState title="Couldn't load your decks" description="Check your connection and try again." action={<Button size="sm" variant="secondary">Try again</Button>} />
          <SuccessState title="Session complete" description="You reviewed 24 cards. 3 are due again tomorrow." action={<Button size="sm">Back to dashboard</Button>} />
        </div>
      </Section>

      <Section id="navigation" title="Navigation" intro="The sidebar groups pages by purpose (your study material, the community, your account), and the current page has an accent bar. Segmented nav switches views within one page.">
        <Card className="flex flex-wrap items-center gap-4 p-5">
          <SegmentedNav
            label="Content type"
            items={[
              { href: "?type=all#navigation", label: "All", current: true },
              { href: "?type=notes#navigation", label: "Notes", current: false },
              { href: "?type=decks#navigation", label: "Decks", current: false },
            ]}
          />
          <span className="text-sm text-muted">Keyboard hints use <Kbd>Space</Kbd> <Kbd>1</Kbd>–<Kbd>4</Kbd></span>
        </Card>
      </Section>
    </>
  );
}
