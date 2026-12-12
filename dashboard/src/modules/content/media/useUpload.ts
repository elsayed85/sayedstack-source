import { useCallback } from 'react';
import { ApiProblem } from '@/shell';
import { useUploadMutation } from '../api/hooks';
import type { Media } from '../api/types';
import { uploadProblem } from './upload';

/** Uploads one image to Content. Refuses non-images and files over 5 MB without a request. */
export function useUpload() {
  const mutation = useUploadMutation();
  const upload = useCallback(
    async (file: File): Promise<Media> => {
      const problem = uploadProblem(file);
      if (problem)
        throw new ApiProblem({
          type: 'upload-refused',
          title: "Can't upload this file",
          status: 0,
          detail: problem,
        });
      return mutation.mutateAsync(file);
    },
    [mutation],
  );
  return { upload, uploading: mutation.isPending };
}
