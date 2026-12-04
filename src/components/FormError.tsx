/** Message d'erreur d'un formulaire refusé, annoncé aux lecteurs d'écran. */
export function FormError({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p
      role="alert"
      className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"
    >
      {message}
    </p>
  );
}
