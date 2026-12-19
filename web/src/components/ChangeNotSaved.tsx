/** Said where a list of the player's was changed, when the device couldn't keep the change */
export default function ChangeNotSaved() {
  return (
    <p role="status">
      <strong>Couldn't save the change:</strong> this device's storage for the app is full.
    </p>
  );
}
