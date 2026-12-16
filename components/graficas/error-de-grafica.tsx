"use client";

import { catchError, type ErrorInfo } from "next/error";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";

function NoSePudoCargar({ titulo }: { titulo: string }, { retry }: ErrorInfo) {
  return (
    <Card className="min-w-0">
      <CardContent className="space-y-3" role="alert">
        <h3 className="font-medium">{titulo}</h3>
        <p className="text-sm text-muted-foreground">No se pudo cargar esta gráfica. Las demás no se afectan.</p>
        <Button type="button" size="sm" variant="outline" onClick={() => retry()}>Reintentar</Button>
      </CardContent>
    </Card>
  );
}

export const ErrorDeGrafica = catchError(NoSePudoCargar);
