"use client";

import { Header } from "@/components/layout/Header";
import { Button } from "@/components/ui/button";
import { ModuleTabs, ResourceManager } from "@/components/modules/ResourceManager";
import { OPTIONS, bdt, errMsg, idOf, mApi } from "@/lib/moduleApi";
import { toast } from "@/lib/toast";
import { useGovernance } from "@/hooks/useGovernance";

export default function OperationsPage() {
  const { config } = useGovernance();
  const flags = config?.featureFlags || ({} as any);
  const tabs = [
    ...(flags.transport
      ? [
          {
            key: "routes",
            label: "Transport routes",
            content: (
              <ResourceManager
                endpoint="/operations/transport/routes"
                title="Route"
                invalidates="routes"
                columns={[
                  { key: "route_code", label: "Code" },
                  { key: "name", label: "Name" },
                  { key: "monthly_fee", label: "Fee", render: (r) => bdt(r.monthly_fee) },
                  { key: "status", label: "Status" },
                ]}
                fields={[
                  { key: "route_code", label: "Code", required: true },
                  { key: "name", label: "Name", required: true },
                  { key: "monthly_fee", label: "Monthly fee", type: "number", required: true },
                  { key: "status", label: "Status", type: "select", options: [{ value: "active", label: "active" }, { value: "inactive", label: "inactive" }] },
                ]}
                defaults={{ status: "active" }}
              />
            ),
          },
          {
            key: "stops",
            label: "Stops",
            content: (
              <ResourceManager
                endpoint="/operations/transport/stops"
                title="Stop"
                columns={[
                  { key: "route_id", label: "Route" },
                  { key: "sequence", label: "#" },
                  { key: "name", label: "Stop" },
                  { key: "pickup_time", label: "Pickup" },
                  { key: "fee", label: "Fee" },
                ]}
                fields={[
                  { key: "route_id", label: "Route", type: "select", required: true, options: OPTIONS.routes },
                  { key: "name", label: "Stop name", required: true },
                  { key: "sequence", label: "Order", type: "number", required: true },
                  { key: "pickup_time", label: "Pickup time", type: "time" },
                  { key: "drop_time", label: "Drop time", type: "time" },
                  { key: "fee", label: "Fee override", type: "number" },
                ]}
              />
            ),
          },
          {
            key: "vehicles",
            label: "Vehicles",
            content: (
              <ResourceManager
                endpoint="/operations/transport/vehicles"
                title="Vehicle"
                columns={[
                  { key: "registration_no", label: "Reg. no." },
                  { key: "capacity", label: "Seats" },
                  { key: "route_id", label: "Route" },
                  { key: "driver_name", label: "Driver" },
                  { key: "fitness_expiry", label: "Fitness expiry" },
                ]}
                fields={[
                  { key: "registration_no", label: "Registration no.", required: true },
                  { key: "capacity", label: "Seats", type: "number", required: true },
                  { key: "route_id", label: "Route", type: "select", options: OPTIONS.routes },
                  { key: "driver_name", label: "Driver" },
                  { key: "driver_phone", label: "Driver phone" },
                  { key: "fitness_expiry", label: "Fitness expiry", type: "date" },
                  { key: "tax_token_expiry", label: "Tax token expiry", type: "date" },
                ]}
              />
            ),
          },
          {
            key: "riders",
            label: "Riders",
            content: (
              <ResourceManager
                endpoint="/operations/transport/assignments"
                title="Rider"
                columns={[
                  { key: "studentName", label: "Student" },
                  { key: "route", label: "Route" },
                  { key: "stop", label: "Stop" },
                  { key: "monthly_fee", label: "Fee", render: (r) => bdt(r.monthly_fee) },
                ]}
                fields={[
                  { key: "student_id", label: "Student", type: "select", required: true, options: OPTIONS.students },
                  { key: "route_id", label: "Route", type: "select", required: true, options: OPTIONS.routes },
                ]}
                readOnly
                rowActions={(r, reload) => (
                  <Button size="sm" variant="ghost" onClick={() => mApi.post(`/operations/transport/assignments/${idOf(r)}/end`).then(reload).catch((e) => toast.error(errMsg(e)))}>
                    End
                  </Button>
                )}
              />
            ),
          },
        ]
      : []),
    ...(flags.hostel
      ? [
          {
            key: "rooms",
            label: "Hostel rooms",
            content: (
              <ResourceManager
                endpoint="/operations/hostel/rooms"
                title="Room"
                columns={[
                  { key: "building_name", label: "Building" },
                  { key: "room_number", label: "Room" },
                  { key: "gender_policy", label: "For" },
                  { key: "bed_capacity", label: "Beds", render: (r) => `${r.occupied_beds || 0}/${r.bed_capacity}` },
                  { key: "monthly_seat_rent", label: "Rent", render: (r) => bdt(r.monthly_seat_rent) },
                ]}
                fields={[
                  { key: "building_name", label: "Building", required: true },
                  { key: "room_number", label: "Room no.", required: true },
                  { key: "gender_policy", label: "Residents", type: "select", required: true, options: [{ value: "male", label: "male" }, { value: "female", label: "female" }] },
                  { key: "bed_capacity", label: "Beds", type: "number", required: true },
                  { key: "monthly_seat_rent", label: "Monthly rent", type: "number", required: true },
                ]}
              />
            ),
          },
          {
            key: "allocations",
            label: "Residents",
            content: (
              <ResourceManager
                endpoint="/operations/hostel/allocations"
                title="Resident"
                readOnly
                columns={[
                  { key: "studentName", label: "Student" },
                  { key: "room", label: "Room", render: (r) => `${r.room?.building_name || ""} ${r.room?.room_number || ""}` },
                  { key: "bed_number", label: "Bed" },
                  { key: "allocated_date", label: "Since" },
                ]}
                fields={[]}
                rowActions={(r, reload) => (
                  <Button size="sm" variant="ghost" onClick={() => mApi.post(`/operations/hostel/allocations/${idOf(r)}/vacate`).then(reload).catch((e) => toast.error(errMsg(e)))}>
                    Vacate
                  </Button>
                )}
              />
            ),
          },
        ]
      : []),
    ...(flags.library
      ? [
          {
            key: "books",
            label: "Library books",
            content: (
              <ResourceManager
                endpoint="/operations/library/books"
                title="Book"
                columns={[
                  { key: "barcode", label: "Barcode" },
                  { key: "title", label: "Title" },
                  { key: "author", label: "Author" },
                  { key: "available_copies", label: "Available", render: (r) => `${r.available_copies}/${r.total_copies}` },
                ]}
                fields={[
                  { key: "barcode", label: "Barcode", required: true },
                  { key: "title", label: "Title", required: true },
                  { key: "author", label: "Author" },
                  { key: "isbn", label: "ISBN" },
                  { key: "category", label: "Category" },
                  { key: "total_copies", label: "Copies", type: "number", required: true },
                  { key: "shelf", label: "Shelf" },
                ]}
              />
            ),
          },
          {
            key: "loans",
            label: "Loans",
            content: (
              <ResourceManager
                endpoint="/operations/library/loans"
                title="Loan"
                readOnly
                columns={[
                  { key: "book", label: "Book" },
                  { key: "due_date", label: "Due" },
                  { key: "status", label: "Status" },
                  { key: "accruedFine", label: "Fine", render: (r) => bdt(r.accruedFine) },
                ]}
                fields={[]}
                rowActions={(r, reload) =>
                  r.status === "issued" && (
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() =>
                        mApi
                          .post(`/operations/library/loans/${idOf(r)}/return`, { waiveFine: r.accruedFine > 0 ? confirm(`Waive the ${bdt(r.accruedFine)} fine?`) : false })
                          .then(reload)
                          .catch((e) => toast.error(errMsg(e)))
                      }
                    >
                      Return
                    </Button>
                  )
                }
              />
            ),
          },
        ]
      : []),
  ];
  return (
    <>
      <Header title="Operations" />
      <main className="mx-auto w-full max-w-[1600px] p-4 sm:p-6 animate-in-page">
        {tabs.length ? <ModuleTabs tabs={tabs} /> : <p className="text-sm text-muted-foreground">Transport, hostel and library modules are turned off. Enable them in Settings → Feature modules.</p>}
      </main>
    </>
  );
}
