// Stockage Azure Blob Storage : fichiers dans le conteneur `AZURE_STORAGE_CONTAINER`
// (défaut « media »), servis directement par Blob Storage (ou un CDN via
// AZURE_STORAGE_PUBLIC_URL). Aucune route de service dans l'API.
import { BlobServiceClient } from '@azure/storage-blob'

export function createAzureBlobStorage({ azure }) {
  const service = BlobServiceClient.fromConnectionString(azure.connectionString)
  const containerClient = service.getContainerClient(azure.container)
  const baseUrl = (azure.publicUrl || containerClient.url).replace(/\/+$/, '')

  const encodeKey = (key) => key.split('/').map(encodeURIComponent).join('/')

  return {
    name: 'azure-blob',

    async put(key, stream, { contentType } = {}) {
      const blob = containerClient.getBlockBlobClient(key)
      await blob.uploadStream(stream, 4 * 1024 * 1024, 4, {
        blobHTTPHeaders: {
          blobContentType: contentType || 'application/octet-stream',
          blobCacheControl: 'public, max-age=31536000, immutable',
        },
      })
      return { key, url: this.getUrl(key) }
    },

    getUrl(key) {
      return `${baseUrl}/${encodeKey(key)}`
    },

    async delete(key) {
      await containerClient.getBlockBlobClient(key).deleteIfExists()
    },

    // Les fichiers sont servis par Blob Storage : rien à enregistrer dans l'API.
    async register() {},
  }
}
