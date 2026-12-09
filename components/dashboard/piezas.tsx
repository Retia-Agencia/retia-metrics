import type { ReactNode } from "react";

export function Tabla({ cabeceras, children }: { cabeceras: string[]; children: ReactNode }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm [&_td:not(:first-child)]:cifra">
        <thead>
          <tr className="border-b text-left text-xs text-muted-foreground">
            {cabeceras.map((cabecera, indice) => (
              <th
                key={cabecera}
                className={indice === 0 ? "py-2 font-medium" : "py-2 text-right font-medium"}
              >
                {cabecera}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y [&_tr]:transition-colors [&_tr:hover]:bg-muted/40">
          {children}
        </tbody>
      </table>
    </div>
  );
}
